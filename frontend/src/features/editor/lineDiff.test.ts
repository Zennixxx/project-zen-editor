import { describe, expect, it } from 'vitest';
import { changedLines } from './lineDiff';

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
