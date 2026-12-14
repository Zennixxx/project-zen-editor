export interface LineChange {
  /** 0-based first changed line. */
  start: number;
  /** 0-based end (exclusive) of the changed lines in the old text. */
  oldEnd: number;
  /** The lines that replace them. */
  lines: string[];
}

/** The smallest run of lines that differs, or null when the texts are equal. */
export function changedLines(oldLines: string[], newLines: string[]): LineChange | null {
  let start = 0;
  const shared = Math.min(oldLines.length, newLines.length);
  while (start < shared && oldLines[start] === newLines[start]) start += 1;
  if (start === oldLines.length && start === newLines.length) return null;
  let suffix = 0;
  while (suffix < shared - start && oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]) suffix += 1;
  return { start, oldEnd: oldLines.length - suffix, lines: newLines.slice(start, newLines.length - suffix) };
}

export interface Hunk {
  /** 0-based line ranges, end exclusive, in the old and the new text. */
  aStart: number;
  aEnd: number;
  bStart: number;
  bEnd: number;
}

const MAX_EDITS = 600;

/** Line hunks that turn `a` into `b` (Myers). Past `MAX_EDITS` differences it falls back to one hunk. */
export function diffHunks(a: string[], b: string[], maxEdits = MAX_EDITS): Hunk[] {
  const change = changedLines(a, b);
  if (!change) return [];
  // The smallest differing run; everything outside it is shared.
  const start = change.start;
  const aMid = a.slice(start, change.oldEnd);
  const bMid = b.slice(start, start + change.lines.length);
  const whole: Hunk = { aStart: start, aEnd: change.oldEnd, bStart: start, bEnd: start + bMid.length };
  if (aMid.length === 0 || bMid.length === 0) return [whole];
  const marks = myers(aMid, bMid, maxEdits);
  if (!marks) return [whole];

  const hunks: Hunk[] = [];
  let i = 0;
  let j = 0;
  while (i < aMid.length || j < bMid.length) {
    if (i < aMid.length && j < bMid.length && !marks.removed[i] && !marks.added[j]) {
      i += 1;
      j += 1;
      continue;
    }
    const hunk: Hunk = { aStart: start + i, aEnd: 0, bStart: start + j, bEnd: 0 };
    while ((i < aMid.length && marks.removed[i]) || (j < bMid.length && marks.added[j])) {
      if (i < aMid.length && marks.removed[i]) i += 1;
      if (j < bMid.length && marks.added[j]) j += 1;
    }
    hunk.aEnd = start + i;
    hunk.bEnd = start + j;
    hunks.push(hunk);
  }
  return hunks;
}

/** Which old lines are removed and which new lines are added, or null when the edit script is too long. */
function myers(a: string[], b: string[], maxEdits: number): { removed: boolean[]; added: boolean[] } | null {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, maxEdits);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0)) ? (v[offset + k + 1] ?? 0) : (v[offset + k - 1] ?? 0) + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return backtrack(trace, n, m, offset);
    }
  }
  return null;
}

function backtrack(trace: Int32Array[], n: number, m: number, offset: number): { removed: boolean[]; added: boolean[] } {
  const removed = new Array<boolean>(n).fill(false);
  const added = new Array<boolean>(m).fill(false);
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d > 0; d -= 1) {
    const v = trace[d] as Int32Array;
    const k = x - y;
    const prevK = k === -d || (k !== d && (v[offset + k - 1] ?? 0) < (v[offset + k + 1] ?? 0)) ? k + 1 : k - 1;
    const prevX = v[offset + prevK] ?? 0;
    const prevY = prevX - prevK;
    if (prevK === k + 1) added[prevY] = true;
    else removed[prevX] = true;
    x = prevX;
    y = prevY;
  }
  return { removed, added };
}

export type MarkerKind = 'added' | 'modified' | 'deleted' | 'deletedEnd';

export interface Marker {
  /** 1-based, inclusive lines of the new text. */
  start: number;
  end: number;
  kind: MarkerKind;
}

/** Gutter markers for hunks: pure additions, replaced lines, and removals between lines. */
export function markersOf(hunks: readonly Hunk[], lineCount: number): Marker[] {
  const markers: Marker[] = [];
  for (const { aStart, aEnd, bStart, bEnd } of hunks) {
    const removed = aEnd - aStart;
    const added = bEnd - bStart;
    if (added === 0) {
      if (bStart >= lineCount) markers.push({ start: lineCount, end: lineCount, kind: 'deletedEnd' });
      else markers.push({ start: bStart + 1, end: bStart + 1, kind: 'deleted' });
    } else if (removed === 0) {
      markers.push({ start: bStart + 1, end: bEnd, kind: 'added' });
    } else {
      const replaced = Math.min(removed, added);
      markers.push({ start: bStart + 1, end: bStart + replaced, kind: 'modified' });
      if (added > removed) markers.push({ start: bStart + replaced + 1, end: bEnd, kind: 'added' });
    }
  }
  return markers;
}
