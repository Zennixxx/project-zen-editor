import { create } from 'zustand';
import { EVENTS, onEvent, type SearchFile } from '../../services/events';
import { cancelSearch, startSearch, type Query } from '../../services/search';
import { currentConfig } from '../../store/config';

export interface SearchState {
  text: string;
  replacement: string;
  showReplace: boolean;
  include: string;
  exclude: string;
  regex: boolean;
  matchCase: boolean;
  wholeWord: boolean;
  files: SearchFile[];
  collapsed: ReadonlySet<string>;
  running: boolean;
  truncated: boolean;
  error: string;
}

export const useSearch = create<SearchState>(() => ({
  text: '',
  replacement: '',
  showReplace: false,
  include: '',
  exclude: '',
  regex: false,
  matchCase: false,
  wholeWord: false,
  files: [],
  collapsed: new Set(),
  running: false,
  truncated: false,
  error: '',
}));

const splitGlobs = (text: string): string[] =>
  text
    .split(',')
    .map((glob) => glob.trim())
    .filter(Boolean);

export function currentQuery(): Query {
  const { text, regex, matchCase, wholeWord, include, exclude } = useSearch.getState();
  return { text, regex, matchCase, wholeWord, include: splitGlobs(include), exclude: [...splitGlobs(exclude), ...currentConfig().filesExclude] };
}

let searchId = 0;
let listening = false;

function listen(): void {
  if (listening) return;
  listening = true;
  onEvent(EVENTS.searchResults, ({ id, files }) => {
    if (id !== searchId) return;
    useSearch.setState((state) => ({ files: mergeFiles(state.files, files ?? []) }));
  });
  onEvent(EVENTS.searchDone, ({ id, truncated, error }) => {
    if (id === searchId) useSearch.setState({ running: false, truncated, error });
  });
}

/** Adds a batch; ripgrep can report one file across two batches. */
export function mergeFiles(current: SearchFile[], batch: SearchFile[]): SearchFile[] {
  const merged = new Map(current.map((file) => [file.path, file]));
  for (const file of batch) {
    const known = merged.get(file.path);
    merged.set(file.path, known ? { ...known, matches: [...(known.matches ?? []), ...(file.matches ?? [])] } : file);
  }
  return [...merged.values()].sort((a, b) => a.rel.localeCompare(b.rel));
}

export async function runSearch(): Promise<void> {
  listen();
  searchId += 1;
  const id = searchId;
  if (!useSearch.getState().text) {
    useSearch.setState({ files: [], running: false, truncated: false, error: '' });
    await cancelSearch();
    return;
  }
  useSearch.setState({ files: [], running: true, truncated: false, error: '' });
  try {
    await startSearch(id, currentQuery());
  } catch (error) {
    useSearch.setState({ running: false, error: String(error).replace(/^Error: /, '') });
  }
}

export function toggleFile(path: string): void {
  useSearch.setState((state) => {
    const collapsed = new Set(state.collapsed);
    if (!collapsed.delete(path)) collapsed.add(path);
    return { collapsed };
  });
}

export function collapseAllFiles(): void {
  useSearch.setState((state) => ({ collapsed: new Set(state.files.map((file) => file.path)) }));
}

export function clearSearch(): void {
  useSearch.setState({ text: '', replacement: '' });
  void runSearch();
}
