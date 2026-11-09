import { describe, expect, it } from 'vitest';
import { parseQuery } from './QuickOpen';

describe('parseQuery', () => {
  it('splits a line and column suffix', () => {
    expect(parseQuery('main.go:12:3')).toEqual({ query: 'main.go', line: 12, column: 3 });
    expect(parseQuery('main.go:12')).toEqual({ query: 'main.go', line: 12, column: 0 });
  });

  it('leaves plain queries alone', () => {
    expect(parseQuery('src/main')).toEqual({ query: 'src/main', line: 0, column: 0 });
  });
});
