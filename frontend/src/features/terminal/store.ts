import { create } from 'zustand';
import { EVENTS, onEvent } from '../../services/events';
import { createTerminal, killTerminal, listShells, listTerminals, renameTerminal, type CreateOptions, type Info, type Shell } from '../../services/terminal';
import { popoutParams } from '../../services/window';
import { currentConfig } from '../../store/config';
import { notify } from '../../store/notifications';
import { useWorkspace } from '../../store/workspace';
import { disposeInstance, ensureInstance, feedData, markExited, measureSize, type TerminalInstance } from './instances';
import { neighbourOf, reconcileGroups, splitGroup } from './layout';

interface TerminalState {
  sessions: Info[];
  shells: Shell[];
  loaded: boolean;
  active: string | null;
  /** Split layout: each group is shown side by side, in tab order. */
  groups: string[][];
  renaming: string | null;
  /** Session whose find widget is open; `tick` re-focuses an already open widget. */
  find: { id: string; tick: number } | null;
  /** Set by commands; the pane of the active session takes the keyboard focus and clears it. */
  focusPending: boolean;
}

export const useTerminals = create<TerminalState>(() => ({
  sessions: [],
  shells: [],
  loaded: false,
  active: null,
  groups: [],
  renaming: null,
  find: null,
  focusPending: false,
}));

const DEFAULT_COLS = 80;
const DEFAULT_ROWS = 24;
const LAYOUT_KEY = 'zen-terminal-layout';

interface SavedLayout {
  groups: string[][];
  active: string | null;
}

// Windows share one origin, so localStorage carries the split layout between the main window and popouts.
function readLayout(): SavedLayout | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null');
    if (typeof parsed !== 'object' || parsed === null) return null;
    const { groups, active } = parsed as Partial<SavedLayout>;
    if (!Array.isArray(groups) || !groups.every((group) => Array.isArray(group) && group.every((id) => typeof id === 'string'))) return null;
    return { groups, active: typeof active === 'string' ? active : null };
  } catch {
    return null;
  }
}

function writeLayout(layout: SavedLayout): void {
  try {
    const text = JSON.stringify(layout);
    if (localStorage.getItem(LAYOUT_KEY) !== text) localStorage.setItem(LAYOUT_KEY, text);
  } catch {
    // Storage can be unavailable; the layout then stays per window.
  }
}

function adoptLayout(saved: SavedLayout): void {
  useTerminals.setState((state) => {
    const ids = state.sessions.map((session) => session.id);
    const groups = reconcileGroups(saved.groups, ids);
    const active = saved.active && ids.includes(saved.active) ? saved.active : state.active;
    return { groups, active };
  });
}

const hooksFor = (id: string) => ({ onFind: () => openFind(id) });

export function terminalInstance(id: string): TerminalInstance {
  return ensureInstance(id, hooksFor(id));
}

export function openFind(id: string): void {
  useTerminals.setState((state) => ({ find: { id, tick: (state.find?.tick ?? 0) + 1 }, active: id }));
}

export function closeFind(): void {
  useTerminals.setState({ find: null });
}

export const requestTerminalFocus = (): void => useTerminals.setState({ focusPending: true });

function applySessions(sessions: Info[]): void {
  const ids = sessions.map((session) => session.id);
  sessions.forEach((session) => {
    terminalInstance(session.id);
    if (session.exited) markExited(session.id, session.exitCode);
  });
  for (const stale of useTerminals.getState().sessions) if (!ids.includes(stale.id)) disposeInstance(stale.id);
  // The shared copy is the freshest one: another window may have split a session this window has not heard of yet.
  const stored = readLayout();
  useTerminals.setState((state) => {
    const groups = reconcileGroups(stored?.groups ?? state.groups, ids);
    const preferred = state.active ?? stored?.active ?? null;
    const active = preferred && ids.includes(preferred) ? preferred : (ids[ids.length - 1] ?? null);
    const find = state.find && ids.includes(state.find.id) ? state.find : null;
    return { sessions, groups, active, find, renaming: state.renaming && ids.includes(state.renaming) ? state.renaming : null, loaded: true };
  });
}

async function refresh(): Promise<void> {
  try {
    applySessions(await listTerminals());
  } catch (error) {
    console.error('list terminals', error);
  }
}

let started = false;
let autoCreated = false;

/** Subscribes this window to the terminal service once; later calls are no-ops. */
export function startTerminals(): void {
  if (started) return;
  started = true;
  onEvent(EVENTS.terminalData, ({ id, seq, data }) => feedData(id, { seq, data }));
  onEvent(EVENTS.terminalExit, ({ id, code }) => markExited(id, code));
  onEvent(EVENTS.terminalChanged, () => void refresh());
  window.addEventListener('storage', (event) => {
    const layout = event.key === LAYOUT_KEY ? readLayout() : null;
    if (layout) adoptLayout(layout);
  });
  useTerminals.subscribe((state, previous) => {
    if (state.loaded && (state.groups !== previous.groups || state.active !== previous.active)) writeLayout({ groups: state.groups, active: state.active });
  });
  void listShells()
    .then((shells) => useTerminals.setState({ shells }))
    .catch((error: unknown) => console.error('list shells', error));
  void refresh().then(() => {
    // The main window opens its first terminal itself; popouts only show what exists.
    if (!popoutParams() && !autoCreated && useTerminals.getState().sessions.length === 0) void newTerminal();
  });
}

function sessionOf(id: string | null): Info | undefined {
  return id ? useTerminals.getState().sessions.find((session) => session.id === id) : undefined;
}

export const activeSession = (): Info | undefined => sessionOf(useTerminals.getState().active);

/** Creates a terminal and makes it the active one. `shellId` falls back to the `terminal.defaultShell` setting. */
export async function newTerminal(options: Partial<CreateOptions> = {}, panes = 1): Promise<Info | null> {
  autoCreated = true;
  // Sizing the session up front keeps the shell from padding its first prompt for the wrong width.
  const size = measureSize(panes);
  const request: CreateOptions = {
    shellId: options.shellId ?? currentConfig().terminalDefaultShell,
    cwd: options.cwd ?? useWorkspace.getState().folder,
    cols: options.cols ?? size?.cols ?? DEFAULT_COLS,
    rows: options.rows ?? size?.rows ?? DEFAULT_ROWS,
  };
  try {
    const info = await createTerminal(request);
    terminalInstance(info.id);
    useTerminals.setState((state) => ({
      sessions: state.sessions.some((session) => session.id === info.id) ? state.sessions : [...state.sessions, info],
      groups: reconcileGroups(state.groups, [...state.sessions.map((session) => session.id), info.id]),
      active: info.id,
      focusPending: true,
    }));
    return info;
  } catch (error) {
    notify('error', 'Could not start terminal', String(error).replace(/^Error: /, ''));
    return null;
  }
}

/** Opens a new terminal in the active group, next to the active one, with the same shell and directory. */
export async function splitTerminal(): Promise<void> {
  const current = activeSession();
  const { groups, active } = useTerminals.getState();
  const shown = groups.find((group) => active !== null && group.includes(active))?.length ?? 0;
  const created = await newTerminal(current ? { shellId: current.shellId, cwd: current.cwd } : {}, shown + 1);
  if (!created || !current) return;
  useTerminals.setState((state) => ({ groups: splitGroup(state.groups, current.id, created.id) }));
}

export async function killSession(id: string): Promise<void> {
  const { sessions, active } = useTerminals.getState();
  const next =
    active === id
      ? neighbourOf(
          sessions.map((session) => session.id),
          id,
        )
      : active;
  try {
    await killTerminal(id);
  } catch (error) {
    notify('error', 'Could not close terminal', String(error).replace(/^Error: /, ''));
    return;
  }
  disposeInstance(id);
  useTerminals.setState((state) => {
    const remaining = state.sessions.filter((session) => session.id !== id);
    return {
      sessions: remaining,
      groups: reconcileGroups(
        state.groups,
        remaining.map((session) => session.id),
      ),
      active: next,
      find: state.find?.id === id ? null : state.find,
      focusPending: next !== null,
    };
  });
}

export function activateSession(id: string): void {
  useTerminals.setState({ active: id, focusPending: true });
}

export function startRename(id: string): void {
  useTerminals.setState({ renaming: id });
}

export async function commitRename(id: string, title: string): Promise<void> {
  if (useTerminals.getState().renaming !== id) return;
  useTerminals.setState({ renaming: null, focusPending: true });
  const trimmed = title.trim();
  if (!trimmed || trimmed === sessionOf(id)?.title) return;
  try {
    await renameTerminal(id, trimmed);
    useTerminals.setState((state) => ({ sessions: state.sessions.map((session) => (session.id === id ? { ...session, title: trimmed } : session)) }));
  } catch (error) {
    notify('error', 'Could not rename terminal', String(error).replace(/^Error: /, ''));
  }
}

export const cancelRename = (): void => useTerminals.setState({ renaming: null, focusPending: true });
