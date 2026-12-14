import { describe, expect, it } from 'vitest';
import { changedLines, diffHunks, markersOf } from './lineDiff';

describe('changedLines', () => {
  it('returns null for equal texts', () => {
    expect(changedLines(['a', ''], ['a', ''])).toBeNull();
  });

  it('narrows to the middle', () => {
    expect(changedLines(['a', 'b', 'c', ''], ['a', 'x', 'y', 'c', ''])).toEqual({ start: 1, oldEnd: 2, lines: ['x', 'y'] });
  });

  it('handles a pure deletion', () => {
    expect(changedLines(['a', 'b', 'c'], ['a', 'c'])).toEqual({ start: 1, oldEnd: 2, lines: [] });
  });

  it('does not count a line as both prefix and suffix', () => {
    expect(changedLines(['a', 'a'], ['a', 'a', 'a'])).toEqual({ start: 2, oldEnd: 2, lines: ['a'] });
  });
});

describe('diffHunks', () => {
  const apply = (a: string[], b: string[]) => {
    // Rebuilds b from a by replacing each hunk, which proves the hunks cover every difference.
    const out: string[] = [];
    let at = 0;
    for (const h of diffHunks(a, b)) {
      out.push(...a.slice(at, h.aStart), ...b.slice(h.bStart, h.bEnd));
      at = h.aEnd;
    }
    return [...out, ...a.slice(at)];
  };

  it('finds separate hunks', () => {
    expect(diffHunks(['a', 'b', 'c', 'd', 'e'], ['a', 'B', 'c', 'd', 'x', 'e'])).toEqual([
      { aStart: 1, aEnd: 2, bStart: 1, bEnd: 2 },
      { aStart: 4, aEnd: 4, bStart: 4, bEnd: 5 },
    ]);
  });

  it('reports nothing for equal texts', () => {
    expect(diffHunks(['a'], ['a'])).toEqual([]);
  });

  it('rebuilds the new text from the hunks', () => {
    const a = ['one', 'two', 'three', 'four', 'five', 'six'];
    const b = ['zero', 'one', 'three', 'FOUR', 'four', 'six', 'seven'];
    expect(apply(a, b)).toEqual(b);
  });

  it('falls back to one hunk past the edit limit', () => {
    expect(diffHunks(['a', 'b', 'c', 'd'], ['w', 'b', 'x', 'd'], 1)).toEqual([{ aStart: 0, aEnd: 3, bStart: 0, bEnd: 3 }]);
  });
});

describe('markersOf', () => {
  it('maps hunks to gutter markers', () => {
    const hunks = [
      { aStart: 0, aEnd: 0, bStart: 0, bEnd: 2 },
      { aStart: 3, aEnd: 4, bStart: 5, bEnd: 8 },
      { aStart: 9, aEnd: 11, bStart: 13, bEnd: 13 },
    ];
    expect(markersOf(hunks, 20)).toEqual([
      { start: 1, end: 2, kind: 'added' },
      { start: 6, end: 6, kind: 'modified' },
      { start: 7, end: 8, kind: 'added' },
      { start: 14, end: 14, kind: 'deleted' },
    ]);
  });

  it('marks a removal at the end of the file on the last line', () => {
    expect(markersOf([{ aStart: 3, aEnd: 4, bStart: 3, bEnd: 3 }], 3)).toEqual([{ start: 3, end: 3, kind: 'deletedEnd' }]);
  });
});
