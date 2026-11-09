import { describe, expect, it } from 'vitest';
import type { Entry } from '../../services/files';
import { compileGlobs } from './glob';
import { baseName, flattenTree, parentOf, relativeTo } from './store';

const entry = (path: string, isDir = false, ignored = false): Entry => ({ path, name: baseName(path), isDir, ignored });

describe('flattenTree', () => {
  const children = {
    'C:\\w': [entry('C:\\w\\.git', true), entry('C:\\w\\src', true), entry('C:\\w\\out', true, true), entry('C:\\w\\a.txt')],
    'C:\\w\\src': [entry('C:\\w\\src\\b.ts')],
    'C:\\w\\out': [entry('C:\\w\\out\\c.js')],
  };

  it('nests expanded folders, applies excludes and inherits ignored', () => {
    const rows = flattenTree('C:\\w', children, new Set(['C:\\w\\src', 'C:\\w\\out']), compileGlobs(['**/.git']));
    expect(rows.map((row) => [row.entry.name, row.depth, row.ignored])).toEqual([
      ['src', 0, false],
      ['b.ts', 1, false],
      ['out', 0, true],
      ['c.js', 1, true],
      ['a.txt', 0, false],
    ]);
  });

  it('hides the children of collapsed folders', () => {
    const rows = flattenTree('C:\\w', children, new Set(), compileGlobs([]));
    expect(rows.map((row) => row.entry.name)).toEqual(['.git', 'src', 'out', 'a.txt']);
  });
});

describe('path helpers', () => {
  it('handle Windows paths', () => {
    expect(parentOf('C:\\w\\a.txt')).toBe('C:\\w');
    expect(baseName('C:\\w\\a.txt')).toBe('a.txt');
    expect(relativeTo('C:\\w', 'C:\\w\\src\\a.txt')).toBe('src/a.txt');
  });
});
