import { create } from 'zustand';
import { EVENTS, onEvent } from '../../services/events';
import { listDir, setWatched, type Entry } from '../../services/files';
import { useSettings } from '../../store/settings';
import { readConfig } from '../../store/config';
import { useWorkspace } from '../../store/workspace';
import { compileGlobs, type PathFilter } from './glob';

export interface Creating {
  dir: string;
  isDir: boolean;
}

interface ExplorerState {
  /** Directory listings by path; a missing key means not loaded yet. */
  children: Record<string, Entry[]>;
  loading: ReadonlySet<string>;
  expanded: ReadonlySet<string>;
  selection: ReadonlySet<string>;
  /** Row with the keyboard cursor; also the anchor end of Shift selection. */
  focused: string | null;
  anchor: string | null;
  renaming: string | null;
  creating: Creating | null;
  clipboard: { paths: string[]; cut: boolean } | null;
  dropTarget: string | null;
}

export const useExplorer = create<ExplorerState>(() => ({
  children: {},
  loading: new Set(),
  expanded: new Set(),
  selection: new Set(),
  focused: null,
  anchor: null,
  renaming: null,
  creating: null,
  clipboard: null,
  dropTarget: null,
}));

export interface Row {
  entry: Entry;
  depth: number;
  ignored: boolean;
}

const storageKey = (folder: string) => `zen-explorer-expanded:${folder}`;

function readExpanded(folder: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(folder)) ?? '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((path): path is string => typeof path === 'string') : []);
  } catch {
    return new Set();
  }
}

function persistExpanded(folder: string, expanded: ReadonlySet<string>): void {
  try {
    localStorage.setItem(storageKey(folder), JSON.stringify([...expanded]));
  } catch {
    // Restoring the expanded folders is a convenience; the tree works without it.
  }
}

export const separatorOf = (path: string): string => (path.includes('\\') ? '\\' : '/');
export const parentOf = (path: string): string => path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')));
export const baseName = (path: string): string => path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1);

export function relativeTo(folder: string, path: string): string {
  return path
    .slice(folder.length)
    .replace(/^[\\/]/, '')
    .replaceAll('\\', '/');
}

function syncWatches(): void {
  const { folder } = useWorkspace.getState();
  if (!folder) return;
  const { expanded } = useExplorer.getState();
  void setWatched('explorer', [folder, ...expanded]).catch((error: unknown) => console.error('watch folders', error));
}

export async function loadDir(dir: string): Promise<void> {
  useExplorer.setState((state) => ({ loading: new Set(state.loading).add(dir) }));
  try {
    const entries = await listDir(dir);
    useExplorer.setState((state) => ({ children: { ...state.children, [dir]: entries } }));
  } catch (error) {
    // A folder deleted behind our back simply drops out of the tree.
    console.warn('list folder', dir, error);
    useExplorer.setState((state) => {
      const children = { ...state.children };
      delete children[dir];
      const expanded = new Set(state.expanded);
      expanded.delete(dir);
      return { children, expanded };
    });
  } finally {
    useExplorer.setState((state) => {
      const loading = new Set(state.loading);
      loading.delete(dir);
      return { loading };
    });
  }
}

let started = false;

/** Loads the tree once and follows disk changes for the life of the window. */
export function startExplorer(): void {
  const { folder } = useWorkspace.getState();
  if (!folder) return;
  if (started) {
    // A popout may have replaced the watches while this window's view was away.
    syncWatches();
    return;
  }
  started = true;
  const expanded = readExpanded(folder);
  useExplorer.setState({ expanded });
  void loadDir(folder);
  expanded.forEach((dir) => void loadDir(dir));
  syncWatches();
  onEvent(EVENTS.filesChanged, ({ dirs }) => {
    const { children } = useExplorer.getState();
    for (const dir of dirs ?? []) if (children[dir]) void loadDir(dir);
  });
}

export function refreshExplorer(): void {
  const { children } = useExplorer.getState();
  Object.keys(children).forEach((dir) => void loadDir(dir));
}

export function setExpanded(path: string, open: boolean): void {
  const state = useExplorer.getState();
  if (state.expanded.has(path) === open) return;
  const expanded = new Set(state.expanded);
  if (open) expanded.add(path);
  else expanded.delete(path);
  useExplorer.setState({ expanded });
  persistExpanded(useWorkspace.getState().folder, expanded);
  syncWatches();
  if (open && !state.children[path]) void loadDir(path);
}

export function collapseAll(): void {
  useExplorer.setState({ expanded: new Set() });
  persistExpanded(useWorkspace.getState().folder, new Set());
  syncWatches();
}

export function currentFilter(): PathFilter {
  return compileGlobs(readConfig(useSettings.getState().sources).filesExclude);
}

/** The visible rows of the tree, top to bottom. */
export function flattenTree(folder: string, children: Record<string, Entry[]>, expanded: ReadonlySet<string>, excluded: PathFilter): Row[] {
  const rows: Row[] = [];
  const visit = (dir: string, depth: number, ignoredParent: boolean) => {
    for (const entry of children[dir] ?? []) {
      if (excluded(relativeTo(folder, entry.path))) continue;
      const ignored = ignoredParent || entry.ignored;
      rows.push({ entry, depth, ignored });
      if (entry.isDir && expanded.has(entry.path)) visit(entry.path, depth + 1, ignored);
    }
  };
  visit(folder, 0, false);
  return rows;
}
