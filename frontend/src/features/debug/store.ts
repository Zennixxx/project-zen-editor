import { createElement } from 'react';
import { create } from 'zustand';
import { setContext } from '../../commands/context';
import {
  EMPTY_SNAPSHOT,
  dapAddWatch,
  dapClearBreakpoints,
  dapClearConsole,
  dapClearWatches,
  dapConfigurations,
  dapContinue,
  dapCreateLaunchConfig,
  dapEvaluateConsole,
  dapPause,
  dapRemoveBreakpoint,
  dapRemoveWatch,
  dapRestart,
  dapSelectFrame,
  dapSelectThread,
  dapSetBreakpointCondition,
  dapSetBreakpointEnabled,
  dapSnapshot,
  dapStart,
  dapStepInto,
  dapStepOut,
  dapStepOver,
  dapStop,
  dapToggleBreakpoint,
  dapUpdateWatch,
  dapVariables,
  normalizeEvent,
  type Breakpoint,
  type DebugSnapshot,
  type LaunchConfig,
  type MissingAdapter,
  type VariableInfo,
} from '../../services/dap';
import { EVENTS, onEvent } from '../../services/events';
import { copyText, setWatched } from '../../services/files';
import { popoutParams } from '../../services/window';
import { notify } from '../../store/notifications';
import { showDialog } from '../../store/overlays';
import { useWorkspace } from '../../store/workspace';
import { Input } from '../../ui';
import { getDock } from '../../workbench/dockInstance';
import { useActiveEditor } from '../editor/activeEditor';
import { saveAll } from '../editor/documents';
import { openInEditor } from '../explorer/actions';
import { runInTerminal } from '../lsp/install';
import { joinPath, samePath } from '../run/model';
import { resolveLaunchConfig } from './model';

interface DebugState {
  snapshot: DebugSnapshot;
  configs: LaunchConfig[];
  configProblems: string[];
  hasLaunchFile: boolean;
  selectedConfig: string;
  expandedVars: Record<number, VariableInfo[]>;
  loadingVars: Record<number, boolean>;
}

const MAX_CONSOLE = 2000;
const WATCH_OWNER = 'debug';
const RELOAD_DELAY_MS = 150;

export const useDebug = create<DebugState>(() => ({
  snapshot: EMPTY_SNAPSHOT,
  configs: [],
  configProblems: [],
  hasLaunchFile: false,
  selectedConfig: '',
  expandedVars: {},
  loadingVars: {},
}));

let subscribers = 0;
let stopSubscription: (() => void) | null = null;
let lastMissingKey = '';
let lastErrorShown = '';

function reportError(title: string, error: unknown): void {
  notify('error', title, String(error).replace(/^Error: /, ''));
}

function notifyMissingAdapter(missing: MissingAdapter): void {
  const key = `${missing.adapter}:${missing.message}:${missing.installCommand ?? ''}`;
  if (key === lastMissingKey) return;
  lastMissingKey = key;

  const cmd = missing.installCommand;
  notify('warning', `${missing.adapter} is not installed`, missing.message, {
    sticky: true,
    code: cmd || undefined,
    actions: cmd
      ? [
          {
            label: 'Run in terminal',
            primary: true,
            run: () => void runInTerminal(cmd),
          },
          { label: 'Copy command', run: () => void copyText(cmd) },
        ]
      : undefined,
  });
}

function syncContextKeys(snap: DebugSnapshot): void {
  setContext('inDebugMode', snap.state !== 'idle');
  setContext('debugPaused', snap.state === 'paused');
}

function applySnapshot(snap: DebugSnapshot): void {
  const prev = useDebug.getState().snapshot;
  const resetVars = prev.state !== snap.state || prev.activeFrameId !== snap.activeFrameId;
  useDebug.setState((state) => ({
    snapshot: snap,
    expandedVars: resetVars ? {} : state.expandedVars,
    loadingVars: resetVars ? {} : state.loadingVars,
  }));
  syncContextKeys(snap);

  if (!popoutParams() && snap.state === 'paused' && (prev.state !== 'paused' || prev.activeFrameId !== snap.activeFrameId)) {
    const frame = snap.frames.find((f) => f.id === snap.activeFrameId) ?? snap.frames[0];
    if (frame?.path && frame.line > 0) {
      openInEditor(frame.path, true, { line: frame.line, column: Math.max(1, frame.column), length: 0 });
    }
  }

  if (snap.missing) {
    notifyMissingAdapter(snap.missing);
  } else {
    lastMissingKey = '';
  }

  if (snap.lastError && snap.lastError !== lastErrorShown) {
    lastErrorShown = snap.lastError;
    notify('error', 'Debug error', snap.lastError);
  } else if (!snap.lastError) {
    lastErrorShown = '';
  }
}

export async function refreshConfigurations(): Promise<void> {
  try {
    const res = await dapConfigurations();
    useDebug.setState((state) => {
      const stillValid = res.configs.some((c) => c.name === state.selectedConfig);
      return {
        configs: res.configs,
        configProblems: res.problems,
        hasLaunchFile: res.exists,
        selectedConfig: stillValid ? state.selectedConfig : (res.configs[0]?.name ?? ''),
      };
    });
  } catch (error) {
    console.error('load launch configurations', error);
  }
}

/** Reference-counted subscription to Go DAP events and `.zen/launch.json` changes. */
export function startDebug(): () => void {
  subscribers += 1;
  if (subscribers === 1) {
    void dapSnapshot()
      .then((snap) => {
        useDebug.setState({ snapshot: snap });
        syncContextKeys(snap);
      })
      .catch((error: unknown) => console.error('dap snapshot', error));
    void refreshConfigurations();

    const stopEvents = onEvent(EVENTS.dapEvent, (raw) => {
      const ev = normalizeEvent(raw);
      if (ev.kind === 'state' && ev.snapshot) {
        applySnapshot(ev.snapshot);
      } else if (ev.kind === 'console' && ev.entries?.length) {
        const incoming = ev.entries;
        useDebug.setState((state) => {
          const merged = [...state.snapshot.console, ...incoming];
          return {
            snapshot: {
              ...state.snapshot,
              console: merged.length > MAX_CONSOLE ? merged.slice(merged.length - MAX_CONSOLE) : merged,
            },
          };
        });
      } else if (ev.kind === 'breakpoints' && ev.breakpoints) {
        const bps = ev.breakpoints;
        useDebug.setState((state) => ({ snapshot: { ...state.snapshot, breakpoints: bps } }));
      } else if (ev.kind === 'watches' && ev.watches) {
        const watches = ev.watches;
        useDebug.setState((state) => ({ snapshot: { ...state.snapshot, watches } }));
      }
    });

    const watchLaunch = () => {
      const folder = useWorkspace.getState().folder;
      if (!folder) return;
      void setWatched(WATCH_OWNER, [folder, joinPath(folder, '.zen')]).catch((error: unknown) => console.error('watch launch.json', error));
    };

    let reloadTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleReload = () => {
      clearTimeout(reloadTimer);
      reloadTimer = setTimeout(() => {
        void refreshConfigurations();
        watchLaunch();
      }, RELOAD_DELAY_MS);
    };

    watchLaunch();
    const stopFiles = onEvent(EVENTS.filesChanged, ({ dirs }) => {
      const folder = useWorkspace.getState().folder;
      if (!folder) return;
      const zenDir = joinPath(folder, '.zen');
      if (dirs?.some((dir) => samePath(dir, folder) || samePath(dir, zenDir))) {
        scheduleReload();
      }
    });

    const stopWorkspace = useWorkspace.subscribe((state, prev) => {
      if (state.folder !== prev.folder) {
        watchLaunch();
        void refreshConfigurations();
      }
    });

    stopSubscription = () => {
      clearTimeout(reloadTimer);
      stopEvents();
      stopFiles();
      stopWorkspace();
      stopSubscription = null;
    };
  }

  return () => {
    subscribers = Math.max(0, subscribers - 1);
    if (subscribers === 0 && stopSubscription) {
      stopSubscription();
    }
  };
}

export function setSelectedConfig(name: string): void {
  useDebug.setState({ selectedConfig: name });
}

export async function startDebugging(explicitConfig?: LaunchConfig): Promise<void> {
  const folder = useWorkspace.getState().folder;
  if (!folder) {
    notify('info', 'Nothing to debug', 'Open a folder first.');
    return;
  }
  const activePath = useActiveEditor.getState().path;
  const { configs, selectedConfig } = useDebug.getState();
  const cfg = explicitConfig ?? resolveLaunchConfig(selectedConfig, configs, activePath, folder);
  if (!cfg) {
    notify('info', 'No launch configuration', 'Create a .zen/launch.json or open a Python or C# file.');
    return;
  }
  await saveAll();
  if (!popoutParams()) void getDock()?.reveal('debugConsole');
  try {
    await dapStart(cfg, activePath ?? '');
  } catch {
    // Backend emits state with missing adapter or lastError toast.
  }
}

export async function startOrContinue(): Promise<void> {
  const { state } = useDebug.getState().snapshot;
  if (state === 'paused') await continueDebugging();
  else if (state === 'idle') await startDebugging();
}

export async function restartDebugging(): Promise<void> {
  try {
    await saveAll();
    await dapRestart();
  } catch (error) {
    reportError('Restart failed', error);
  }
}

export async function stopDebugging(): Promise<void> {
  try {
    await dapStop();
  } catch (error) {
    reportError('Stop failed', error);
  }
}

export async function continueDebugging(): Promise<void> {
  try {
    await dapContinue();
  } catch (error) {
    reportError('Continue failed', error);
  }
}

export async function pauseDebugging(): Promise<void> {
  try {
    await dapPause();
  } catch (error) {
    reportError('Pause failed', error);
  }
}

export async function stepOver(): Promise<void> {
  try {
    await dapStepOver();
  } catch (error) {
    reportError('Step over failed', error);
  }
}

export async function stepInto(): Promise<void> {
  try {
    await dapStepInto();
  } catch (error) {
    reportError('Step into failed', error);
  }
}

export async function stepOut(): Promise<void> {
  try {
    await dapStepOut();
  } catch (error) {
    reportError('Step out failed', error);
  }
}

export async function selectFrame(frameId: number): Promise<void> {
  try {
    await dapSelectFrame(frameId);
  } catch (error) {
    reportError('Select frame failed', error);
  }
}

export async function selectThread(threadId: number): Promise<void> {
  try {
    await dapSelectThread(threadId);
  } catch (error) {
    reportError('Select thread failed', error);
  }
}

export async function loadVariables(ref: number): Promise<void> {
  if (ref <= 0) return;
  useDebug.setState((state) => ({ loadingVars: { ...state.loadingVars, [ref]: true } }));
  try {
    const vars = await dapVariables(ref);
    useDebug.setState((state) => ({
      expandedVars: { ...state.expandedVars, [ref]: vars },
      loadingVars: { ...state.loadingVars, [ref]: false },
    }));
  } catch {
    useDebug.setState((state) => ({ loadingVars: { ...state.loadingVars, [ref]: false } }));
  }
}

export async function toggleBreakpoint(path: string, line: number): Promise<void> {
  try {
    const bps = await dapToggleBreakpoint(path, line);
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, breakpoints: bps } }));
  } catch (error) {
    reportError('Breakpoint error', error);
  }
}

export async function setBreakpointEnabled(id: string, enabled: boolean): Promise<void> {
  try {
    const bps = await dapSetBreakpointEnabled(id, enabled);
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, breakpoints: bps } }));
  } catch (error) {
    reportError('Breakpoint error', error);
  }
}

function promptCondition(title: string, initial: string): Promise<string | undefined> {
  let value = initial;
  const body = createElement(
    'div',
    { className: 'flex flex-col gap-2' },
    createElement('p', { className: 'text-descriptionForeground text-xs' }, 'Break when expression evaluates to true (leave empty to remove condition):'),
    createElement(Input, {
      autoFocus: true,
      defaultValue: initial,
      placeholder: 'e.g. count > 10',
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        value = e.target.value;
      },
      onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const btn = e.currentTarget.closest('[role="dialog"]')?.querySelector<HTMLButtonElement>('button[data-primary], button:last-of-type');
          btn?.click();
        }
      },
    }),
  );
  return showDialog<boolean>(title, body, [
    { label: 'Cancel', value: false },
    { label: 'Save', value: true, variant: 'primary' },
  ]).then((confirmed) => (confirmed ? value : undefined));
}

export async function editBreakpointCondition(bp: Breakpoint): Promise<void> {
  const next = await promptCondition('Edit Breakpoint Condition', bp.condition ?? '');
  if (next === undefined) return;
  try {
    const bps = await dapSetBreakpointCondition(bp.id, next);
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, breakpoints: bps } }));
  } catch (error) {
    reportError('Breakpoint error', error);
  }
}

export async function addConditionalBreakpoint(path: string, line: number): Promise<void> {
  const cond = await promptCondition('Add Conditional Breakpoint', '');
  if (cond === undefined) return;
  try {
    const bps = await dapToggleBreakpoint(path, line);
    const created = bps.find((b) => b.line === line);
    const updated = created && cond.trim() ? await dapSetBreakpointCondition(created.id, cond) : bps;
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, breakpoints: updated } }));
  } catch (error) {
    reportError('Breakpoint error', error);
  }
}

export async function removeBreakpoint(id: string): Promise<void> {
  try {
    const bps = await dapRemoveBreakpoint(id);
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, breakpoints: bps } }));
  } catch (error) {
    reportError('Breakpoint error', error);
  }
}

export async function clearBreakpoints(): Promise<void> {
  try {
    const bps = await dapClearBreakpoints();
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, breakpoints: bps } }));
  } catch (error) {
    reportError('Breakpoint error', error);
  }
}

export async function addWatch(expression: string): Promise<void> {
  try {
    const watches = await dapAddWatch(expression);
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, watches } }));
  } catch (error) {
    reportError('Watch error', error);
  }
}

export async function updateWatch(id: string, expression: string): Promise<void> {
  try {
    const watches = await dapUpdateWatch(id, expression);
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, watches } }));
  } catch (error) {
    reportError('Watch error', error);
  }
}

export async function removeWatch(id: string): Promise<void> {
  try {
    const watches = await dapRemoveWatch(id);
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, watches } }));
  } catch (error) {
    reportError('Watch error', error);
  }
}

export async function clearWatches(): Promise<void> {
  try {
    const watches = await dapClearWatches();
    useDebug.setState((state) => ({ snapshot: { ...state.snapshot, watches } }));
  } catch (error) {
    reportError('Watch error', error);
  }
}

export async function evaluateConsole(expression: string): Promise<void> {
  try {
    await dapEvaluateConsole(expression);
  } catch (error) {
    reportError('Evaluate failed', error);
  }
}

export function clearConsole(): void {
  void dapClearConsole();
  useDebug.setState((state) => ({ snapshot: { ...state.snapshot, console: [] } }));
}

export async function openOrCreateLaunchJson(): Promise<void> {
  try {
    const path = await dapCreateLaunchConfig();
    await refreshConfigurations();
    openInEditor(path, false);
  } catch (error) {
    reportError('Could not open launch.json', error);
  }
}
