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
