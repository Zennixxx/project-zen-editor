import { describe, expect, it } from 'vitest';
import { compileGlobs } from './glob';

describe('compileGlobs', () => {
  it('matches a name at any depth with **/', () => {
    const test = compileGlobs(['**/.git']);
    expect(test('.git')).toBe(true);
    expect(test('a/b/.git')).toBe(true);
    expect(test('a/.github')).toBe(false);
  });

  it('keeps * inside one segment', () => {
    const test = compileGlobs(['src/*.ts']);
    expect(test('src/a.ts')).toBe(true);
    expect(test('src/a/b.ts')).toBe(false);
  });

  it('supports alternatives and ?', () => {
    const test = compileGlobs(['**/*.{pyc,pyo}', 'a?c']);
    expect(test('x/y.pyc')).toBe(true);
    expect(test('y.pyo')).toBe(true);
    expect(test('y.py')).toBe(false);
    expect(test('abc')).toBe(true);
    expect(test('a/c')).toBe(false);
  });

  it('ignores case and treats dots literally', () => {
    const test = compileGlobs(['**/Thumbs.db']);
    expect(test('x/thumbs.db')).toBe(true);
    expect(test('x/thumbsXdb')).toBe(false);
  });
});
