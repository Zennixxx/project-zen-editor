import { describe, expect, it } from 'vitest';
import { fuzzyScore } from './fuzzy';

describe('fuzzyScore', () => {
  it('rejects non-subsequences', () => {
    expect(fuzzyScore('xyz', 'Toggle Panel')).toBeNull();
  });
  it('is case-insensitive and ignores spaces in the query', () => {
    expect(fuzzyScore('TOG pan', 'Toggle Panel')).not.toBeNull();
  });
  it('ranks word starts and runs above scattered matches', () => {
    const start = fuzzyScore('pan', 'Toggle Panel') ?? 0;
    const scattered = fuzzyScore('pan', 'Open Background') ?? 0;
    expect(start).toBeGreaterThan(scattered);
  });
});
