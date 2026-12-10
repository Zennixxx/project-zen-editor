import { describe, expect, it } from 'vitest';
import { SessionFeed, type Chunk } from './replay';

function feed(): { feed: SessionFeed; written: Chunk[] } {
  const written: Chunk[] = [];
  return { feed: new SessionFeed((chunk) => written.push(chunk)), written };
}

describe('SessionFeed', () => {
  it('holds events back until the snapshot is applied', () => {
    const { feed: f, written } = feed();
    f.push({ seq: 4, data: 'd' });
    expect(written).toEqual([]);
    f.start({ seq: 3, data: 'abc' });
    expect(written.map((chunk) => chunk.data)).toEqual(['abc', 'd']);
  });

  it('drops events the snapshot already contains', () => {
    const { feed: f, written } = feed();
    f.push({ seq: 2, data: 'b' });
    f.push({ seq: 3, data: 'c' });
    f.push({ seq: 4, data: 'd' });
    f.start({ seq: 3, data: 'abc' });
    expect(written.map((chunk) => chunk.seq)).toEqual([3, 4]);
  });

  it('passes live events straight through afterwards and ignores repeats', () => {
    const { feed: f, written } = feed();
    f.start({ seq: 0, data: '' });
    f.push({ seq: 1, data: 'a' });
    f.push({ seq: 1, data: 'a' });
    f.push({ seq: 2, data: 'b' });
    expect(written.map((chunk) => chunk.seq)).toEqual([1, 2]);
  });

  it('does not write an empty snapshot and starts only once', () => {
    const { feed: f, written } = feed();
    f.start({ seq: 0, data: '' });
    f.start({ seq: 9, data: 'late' });
    f.push({ seq: 1, data: 'a' });
    expect(written).toEqual([{ seq: 1, data: 'a' }]);
  });
});
