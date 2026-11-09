import { describe, expect, it } from 'vitest';
import type { SearchFile } from '../../services/events';
import { mergeFiles } from './store';

const match = (line: number) => ({ line, column: 1, length: 1, before: '', text: 'a', after: '' });
const file = (rel: string, ...lines: number[]): SearchFile => ({ path: `C:\\w\\${rel}`, rel, matches: lines.map(match) });

describe('mergeFiles', () => {
  it('keeps files sorted and joins matches of the same file', () => {
    const merged = mergeFiles([file('b.txt', 1)], [file('a.txt', 2), file('b.txt', 3)]);
    expect(merged.map((item) => item.rel)).toEqual(['a.txt', 'b.txt']);
    expect(merged[1]?.matches?.map((item) => item.line)).toEqual([1, 3]);
  });
});
