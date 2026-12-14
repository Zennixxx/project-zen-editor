import type { ContextItem } from '../../services/agent';
import type { Problem } from '../lsp/problemsModel';

const MAX_PROBLEMS = 50;
const MAX_SELECTION_CHARS = 20000;

const nameOf = (path: string): string => path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1);

const relative = (folder: string, path: string): string => {
  const inside = folder && path.toLowerCase().startsWith(folder.toLowerCase()) ? path.slice(folder.length) : path;
  return inside.replace(/^[\\/]/, '').replaceAll('\\', '/');
};

export const fileItem = (path: string): ContextItem => ({ kind: 'file', path });
export const folderItem = (path: string): ContextItem => ({ kind: 'folder', path });

/** Null when nothing is selected. */
export function selectionItem(path: string, text: string, startLine: number, endLine: number): ContextItem | null {
  if (!text.trim()) return null;
  return { kind: 'selection', path, text: text.slice(0, MAX_SELECTION_CHARS), startLine, endLine };
}

const SEVERITY_RANK = { error: 0, warning: 1, info: 2, hint: 3 } as const;

/** Errors first, as `rel:line:col severity message`; null when there are no problems. */
export function problemsItem(problems: readonly Problem[], folder: string): ContextItem | null {
  if (problems.length === 0) return null;
  const sorted = [...problems].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.path.localeCompare(b.path) || a.line - b.line);
  const lines = sorted.slice(0, MAX_PROBLEMS).map((problem) => {
    const source = problem.source ? ` [${problem.source}${problem.code ? ` ${problem.code}` : ''}]` : '';
    return `${relative(folder, problem.path)}:${problem.line}:${problem.column} ${problem.severity}${source} ${problem.message.replaceAll('\n', ' ')}`;
  });
  if (sorted.length > MAX_PROBLEMS) lines.push(`… and ${sorted.length - MAX_PROBLEMS} more`);
  return { kind: 'problems', text: lines.join('\n') };
}

/** The same item must not be attached twice. */
export function addItem(items: readonly ContextItem[], item: ContextItem): ContextItem[] {
  const same = (other: ContextItem) => other.kind === item.kind && other.path === item.path && other.startLine === item.startLine && other.endLine === item.endLine;
  // Selections and problems describe the moment they were added, so a new one replaces the old.
  if (item.kind === 'problems') return [...items.filter((other) => other.kind !== 'problems'), item];
  return items.some(same) ? [...items] : [...items, item];
}

/** What the message carries: the active file unless dismissed, then the chips the user added. */
export function buildContext(activePath: string | null, includeActive: boolean, chips: readonly ContextItem[]): ContextItem[] {
  const items = [...chips];
  const covered = chips.some((chip) => chip.kind === 'file' && chip.path === activePath);
  if (includeActive && activePath && !covered) items.unshift({ kind: 'activeFile', path: activePath });
  return items;
}

export function chipLabel(item: ContextItem, folder: string): string {
  switch (item.kind) {
    case 'selection': {
      const lines = (item.endLine ?? 0) - (item.startLine ?? 0) + 1;
      return `Selection · ${lines} ${lines === 1 ? 'line' : 'lines'}`;
    }
    case 'problems':
      return `Problems · ${item.text ? item.text.split('\n').filter((line) => !line.startsWith('…')).length : 0}`;
    case 'folder':
      return `${relative(folder, item.path ?? '') || nameOf(item.path ?? '')}/`;
    default:
      return nameOf(item.path ?? '');
  }
}

export interface FolderCandidate {
  path: string;
  /** Forward slashes, relative to the workspace. */
  rel: string;
}

const subsequence = (text: string, query: string): boolean => {
  const wanted = query.toLowerCase();
  let at = 0;
  for (const char of text.toLowerCase()) if (char === wanted.charAt(at)) at += 1;
  return at >= wanted.length;
};

/** Folders that contain the matched files, shallow ones first. The file index has no folder entries of its own. */
export function folderCandidates(files: readonly { path: string; rel: string }[], query: string, limit: number): FolderCandidate[] {
  const found = new Map<string, FolderCandidate>();
  for (const file of files) {
    const segments = file.rel.split('/');
    let path = file.path;
    for (let depth = segments.length - 1; depth > 0; depth -= 1) {
      path = path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')));
      const rel = segments.slice(0, depth).join('/');
      if (!found.has(path) && subsequence(rel, query)) found.set(path, { path, rel });
    }
  }
  return [...found.values()].sort((a, b) => a.rel.split('/').length - b.rel.split('/').length || a.rel.localeCompare(b.rel)).slice(0, limit);
}
