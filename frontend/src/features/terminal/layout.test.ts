import { describe, expect, it } from 'vitest';
import { neighbourOf, reconcileGroups, splitGroup } from './layout';

describe('reconcileGroups', () => {
  it('drops dead sessions, empty groups and appends new sessions', () => {
    expect(reconcileGroups([['a', 'b'], ['c']], ['a', 'c', 'd'])).toEqual([['a'], ['c'], ['d']]);
    expect(reconcileGroups([['a', 'b'], ['c']], ['a', 'b', 'c'])).toEqual([['a', 'b'], ['c']]);
  });
});

describe('splitGroup', () => {
  it('inserts the new session after the target', () => {
    expect(splitGroup([['a', 'b'], ['c']], 'a', 'd')).toEqual([['a', 'd', 'b'], ['c']]);
  });
  it('moves a session out of its previous group', () => {
    expect(splitGroup([['a'], ['b', 'c']], 'a', 'c')).toEqual([['a', 'c'], ['b']]);
  });
});

describe('neighbourOf', () => {
  it('prefers the tab that takes the closed one place', () => {
    expect(neighbourOf(['a', 'b', 'c'], 'b')).toBe('c');
    expect(neighbourOf(['a', 'b', 'c'], 'c')).toBe('b');
    expect(neighbourOf(['a'], 'a')).toBeNull();
  });
});
