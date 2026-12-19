import {
  Service,
  type Breakpoint,
  type ConfigurationsResult as RawConfigurationsResult,
  type ConsoleEntry,
  type DebugEvent as RawDebugEvent,
  type LaunchConfig,
  type MissingAdapter,
  type ScopeInfo,
  type Snapshot as RawSnapshot,
  type StackFrameInfo,
  type ThreadInfo,
  type VariableInfo,
  type WatchEntry,
} from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/dap';
import { isDesktop } from './runtime';

export type { Breakpoint, ConsoleEntry, LaunchConfig, MissingAdapter, ScopeInfo, StackFrameInfo, ThreadInfo, VariableInfo, WatchEntry };

export type SessionState = 'idle' | 'starting' | 'running' | 'paused';

export interface ConfigurationsResult {
  configs: LaunchConfig[];
  problems: string[];
  exists: boolean;
}

export interface DebugSnapshot {
  state: SessionState;
  configName: string;
  adapterType: string;
  pauseReason: string;
  threadId: number;
  threads: ThreadInfo[];
  frames: StackFrameInfo[];
  activeFrameId: number;
  scopes: ScopeInfo[];
  locals: VariableInfo[];
  watches: WatchEntry[];
  breakpoints: Breakpoint[];
  console: ConsoleEntry[];
  lastError: string;
  missing: MissingAdapter | null;
}

export interface DebugEvent {
  kind: string;
  snapshot?: DebugSnapshot;
  entries?: ConsoleEntry[];
  breakpoints?: Breakpoint[];
  watches?: WatchEntry[];
}

export const EMPTY_SNAPSHOT: DebugSnapshot = {
  state: 'idle',
  configName: '',
  adapterType: '',
  pauseReason: '',
  threadId: 0,
  threads: [],
  frames: [],
  activeFrameId: 0,
  scopes: [],
  locals: [],
  watches: [],
  breakpoints: [],
  console: [],
  lastError: '',
  missing: null,
};

function asSessionState(value: string | undefined): SessionState {
  if (value === 'starting' || value === 'running' || value === 'paused') return value;
  return 'idle';
}

export function normalizeSnapshot(raw: RawSnapshot): DebugSnapshot {
  return {
    state: asSessionState(raw.state),
    configName: raw.configName ?? '',
    adapterType: raw.adapterType ?? '',
    pauseReason: raw.pauseReason ?? '',
    threadId: raw.threadId ?? 0,
    threads: raw.threads ?? [],
    frames: raw.frames ?? [],
    activeFrameId: raw.activeFrameId ?? 0,
    scopes: raw.scopes ?? [],
    locals: raw.locals ?? [],
    watches: raw.watches ?? [],
    breakpoints: raw.breakpoints ?? [],
    console: raw.console ?? [],
    lastError: raw.lastError ?? '',
    missing: raw.missing ?? null,
  };
}

export function normalizeEvent(raw: RawDebugEvent): DebugEvent {
  return {
    kind: raw.kind,
    snapshot: raw.snapshot ? normalizeSnapshot(raw.snapshot) : undefined,
    entries: raw.entries ?? undefined,
    breakpoints: raw.breakpoints ?? undefined,
    watches: raw.watches ?? undefined,
  };
}

const DESKTOP_ONLY = 'Debugging is available in the desktop app only';

function desktop<T>(call: () => Promise<T>): Promise<T> {
  return isDesktop() ? call() : Promise.reject(new Error(DESKTOP_ONLY));
}

export const dapSnapshot = async (): Promise<DebugSnapshot> => (isDesktop() ? normalizeSnapshot(await Service.Snapshot()) : EMPTY_SNAPSHOT);

export const dapConfigurations = async (): Promise<ConfigurationsResult> => {
  if (!isDesktop()) return { configs: [], problems: [], exists: false };
  const raw: RawConfigurationsResult = await Service.Configurations();
  return { configs: raw.configs ?? [], problems: raw.problems ?? [], exists: raw.exists };
};

export const dapCreateLaunchConfig = (): Promise<string> => desktop(() => Service.CreateLaunchConfig());
export const dapStart = (config: LaunchConfig, activeFile: string): Promise<void> => desktop(() => Service.Start(config, activeFile));
export const dapRestart = (): Promise<void> => desktop(() => Service.Restart());
export const dapStop = (): Promise<void> => desktop(() => Service.Stop());
export const dapContinue = (): Promise<void> => desktop(() => Service.Continue());
export const dapPause = (): Promise<void> => desktop(() => Service.Pause());
export const dapStepOver = (): Promise<void> => desktop(() => Service.StepOver());
export const dapStepInto = (): Promise<void> => desktop(() => Service.StepInto());
export const dapStepOut = (): Promise<void> => desktop(() => Service.StepOut());
export const dapSelectFrame = (frameId: number): Promise<void> => desktop(() => Service.SelectFrame(frameId));
export const dapSelectThread = (threadId: number): Promise<void> => desktop(() => Service.SelectThread(threadId));
export const dapVariables = async (ref: number): Promise<VariableInfo[]> => (isDesktop() ? ((await Service.Variables(ref)) ?? []) : []);
export const dapEvaluateConsole = (expression: string): Promise<ConsoleEntry> => desktop(() => Service.EvaluateConsole(expression));
export const dapClearConsole = (): Promise<void> => (isDesktop() ? Service.ClearConsole() : Promise.resolve());
export const dapToggleBreakpoint = async (path: string, line: number): Promise<Breakpoint[]> => (await desktop(() => Service.ToggleBreakpoint(path, line))) ?? [];
export const dapSetBreakpointEnabled = async (id: string, enabled: boolean): Promise<Breakpoint[]> => (await desktop(() => Service.SetBreakpointEnabled(id, enabled))) ?? [];
export const dapSetBreakpointCondition = async (id: string, condition: string): Promise<Breakpoint[]> => (await desktop(() => Service.SetBreakpointCondition(id, condition))) ?? [];
export const dapRemoveBreakpoint = async (id: string): Promise<Breakpoint[]> => (await desktop(() => Service.RemoveBreakpoint(id))) ?? [];
export const dapClearBreakpoints = async (): Promise<Breakpoint[]> => (await desktop(() => Service.ClearBreakpoints())) ?? [];
export const dapAddWatch = async (expression: string): Promise<WatchEntry[]> => (await desktop(() => Service.AddWatch(expression))) ?? [];
export const dapUpdateWatch = async (id: string, expression: string): Promise<WatchEntry[]> => (await desktop(() => Service.UpdateWatch(id, expression))) ?? [];
export const dapRemoveWatch = async (id: string): Promise<WatchEntry[]> => (await desktop(() => Service.RemoveWatch(id))) ?? [];
export const dapClearWatches = async (): Promise<WatchEntry[]> => (await desktop(() => Service.ClearWatches())) ?? [];
