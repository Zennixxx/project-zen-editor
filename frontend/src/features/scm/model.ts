import type { Change } from '../../services/git';

export type ChangeGroup = 'staged' | 'unstaged' | 'untracked' | 'conflict';

export const GROUP_ORDER: readonly ChangeGroup[] = ['conflict', 'staged', 'unstaged', 'untracked'];

export const GROUP_TITLES: Record<ChangeGroup, string> = {
  conflict: 'Merge Conflicts',
  staged: 'Staged Changes',
  unstaged: 'Changes',
  untracked: 'Untracked',
};

/** Letter shown next to a file, in Explorer and in the Source Control view. */
export type Letter = 'M' | 'A' | 'D' | 'R' | 'U' | 'C';

export interface GitDiffParams {
  path: string;
  /** Path of the original side when the file was renamed in the index. */
  origPath?: string;
  group: Exclude<ChangeGroup, 'conflict'>;
  status: string;
  preview?: boolean;
}

export type Groups = Record<ChangeGroup, Change[]>;

/** Stable path order that keeps Cyrillic names in alphabet order. */
const byRel = (a: Change, b: Change): number => a.rel.localeCompare(b.rel, undefined, { numeric: true, sensitivity: 'base' });

export function groupChanges(changes: readonly Change[] | null): Groups {
  const groups: Groups = { conflict: [], staged: [], unstaged: [], untracked: [] };
  for (const change of changes ?? []) (groups[change.group as ChangeGroup] ?? groups.unstaged).push(change);
  for (const group of GROUP_ORDER) groups[group].sort(byRel);
  return groups;
}

export function letterOf(change: Pick<Change, 'group' | 'status'>): Letter {
  if (change.group === 'conflict') return 'C';
  if (change.group === 'untracked') return 'U';
  switch (change.status) {
    case 'A':
    case 'C':
      return 'A';
    case 'D':
    case 'R':
    case 'M':
      return change.status;
    case 'U':
      return 'C';
    case '?':
      return 'U';
    default:
      return 'M';
  }
}

/** Which letter wins when a file is changed in the index and in the working tree. */
const PRIORITY: Record<Letter, number> = { C: 6, D: 5, M: 4, R: 3, A: 2, U: 1 };

export interface Decorations {
  files: ReadonlyMap<string, Letter>;
  /** Folders tint by the strongest change below them; a deleted file reads as a modified folder. */
  folders: ReadonlyMap<string, Letter>;
}

export const NO_DECORATIONS: Decorations = { files: new Map(), folders: new Map() };

const parentOf = (path: string): string => path.slice(0, Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')));

export function buildDecorations(changes: readonly Change[] | null, root: string): Decorations {
  const files = new Map<string, Letter>();
  const folders = new Map<string, Letter>();
  const stronger = (map: Map<string, Letter>, key: string, letter: Letter) => {
    const current = map.get(key);
    if (!current || PRIORITY[letter] > PRIORITY[current]) map.set(key, letter);
  };
  for (const change of changes ?? []) stronger(files, change.path, letterOf(change));
  for (const [path, letter] of files) {
    const tint = letter === 'D' ? 'M' : letter;
    let dir = parentOf(path);
    while (dir.length > root.length && dir !== parentOf(dir)) {
      stronger(folders, dir, tint);
      dir = parentOf(dir);
    }
  }
  return { files, folders };
}

export const LETTER_CLASS: Record<Letter, string> = {
  M: 'text-gitDecoration-modifiedResourceForeground',
  A: 'text-gitDecoration-addedResourceForeground',
  R: 'text-gitDecoration-addedResourceForeground',
  D: 'text-gitDecoration-deletedResourceForeground',
  U: 'text-gitDecoration-untrackedResourceForeground',
  C: 'text-gitDecoration-conflictingResourceForeground',
};

export function absolutePath(root: string, rel: string): string {
  const separator = root.includes('\\') ? '\\' : '/';
  return `${root}${separator}${rel.split('/').join(separator)}`;
}

/** The folder part of a repo-relative path, for the dimmed hint after the file name. */
export function dirOf(rel: string): string {
  const at = rel.lastIndexOf('/');
  return at < 0 ? '' : rel.slice(0, at);
}

export function leafOf(rel: string): string {
  return rel.slice(rel.lastIndexOf('/') + 1);
}

export function diffParamsOf(change: Change, root: string): GitDiffParams | null {
  if (change.group === 'conflict') return null;
  return {
    path: change.path,
    origPath: change.origRel ? absolutePath(root, change.origRel) : undefined,
    group: change.group as GitDiffParams['group'],
    status: change.status,
  };
}

export function diffTitle(params: GitDiffParams, name: string): string {
  const where = params.group === 'staged' ? 'Index' : params.group === 'untracked' ? 'Untracked' : 'Working Tree';
  return `${name} (${where})`;
}

/** Added and removed line counts of a Monaco line-change list. */
export function countLines(changes: readonly { originalStartLineNumber: number; originalEndLineNumber: number; modifiedStartLineNumber: number; modifiedEndLineNumber: number }[] | null): {
  added: number;
  removed: number;
} {
  let added = 0;
  let removed = 0;
  for (const change of changes ?? []) {
    if (change.modifiedEndLineNumber > 0) added += change.modifiedEndLineNumber - change.modifiedStartLineNumber + 1;
    if (change.originalEndLineNumber > 0) removed += change.originalEndLineNumber - change.originalStartLineNumber + 1;
  }
  return { added, removed };
}
