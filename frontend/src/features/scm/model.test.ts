import { describe, expect, it } from 'vitest';
import type { Change } from '../../services/git';
import { absolutePath, buildDecorations, countLines, dirOf, groupChanges, letterOf, leafOf } from './model';

const change = (rel: string, group: string, status: string, origRel = ''): Change => ({ path: `C:\\w\\${rel.replaceAll('/', '\\')}`, rel, origRel, group, status });

describe('groupChanges', () => {
  it('splits by group and sorts by path, Cyrillic included', () => {
    const groups = groupChanges([
      change('b.ts', 'unstaged', 'M'),
      change('Яблоко.txt', 'untracked', '?'),
      change('a.ts', 'unstaged', 'M'),
      change('Арбуз.txt', 'untracked', '?'),
      change('s.ts', 'staged', 'A'),
    ]);
    expect(groups.unstaged.map((c) => c.rel)).toEqual(['a.ts', 'b.ts']);
    expect(groups.untracked.map((c) => c.rel)).toEqual(['Арбуз.txt', 'Яблоко.txt']);
    expect(groups.staged).toHaveLength(1);
    expect(groups.conflict).toHaveLength(0);
  });

  it('accepts a null list', () => {
    expect(groupChanges(null).staged).toEqual([]);
  });
});

describe('letterOf', () => {
  it('maps groups and statuses to badges', () => {
    expect(letterOf({ group: 'untracked', status: '?' })).toBe('U');
    expect(letterOf({ group: 'conflict', status: 'U' })).toBe('C');
    expect(letterOf({ group: 'staged', status: 'R' })).toBe('R');
    expect(letterOf({ group: 'staged', status: 'C' })).toBe('A');
    expect(letterOf({ group: 'unstaged', status: 'D' })).toBe('D');
  });
});

describe('buildDecorations', () => {
  it('lets the strongest change win and tints parent folders up to the root', () => {
    const decorations = buildDecorations(
      [change('src/lib/a.ts', 'staged', 'A'), change('src/lib/a.ts', 'unstaged', 'M'), change('src/new.ts', 'untracked', '?'), change('docs/old.md', 'unstaged', 'D')],
      'C:\\w',
    );
    expect(decorations.files.get('C:\\w\\src\\lib\\a.ts')).toBe('M');
    expect(decorations.files.get('C:\\w\\src\\new.ts')).toBe('U');
    expect(decorations.folders.get('C:\\w\\src\\lib')).toBe('M');
    expect(decorations.folders.get('C:\\w\\src')).toBe('M');
    expect(decorations.folders.get('C:\\w\\docs')).toBe('M');
    expect(decorations.folders.has('C:\\w')).toBe(false);
  });
});

describe('path helpers', () => {
  it('splits repo paths and builds absolute ones', () => {
    expect(dirOf('src/lib/a.ts')).toBe('src/lib');
    expect(dirOf('a.ts')).toBe('');
    expect(leafOf('src/Файл.ts')).toBe('Файл.ts');
    expect(absolutePath('C:\\w', 'src/Файл.ts')).toBe('C:\\w\\src\\Файл.ts');
    expect(absolutePath('/home/w', 'src/a.ts')).toBe('/home/w/src/a.ts');
  });
});

describe('countLines', () => {
  it('counts added and removed lines of Monaco line changes', () => {
    expect(
      countLines([
        { originalStartLineNumber: 1, originalEndLineNumber: 2, modifiedStartLineNumber: 1, modifiedEndLineNumber: 4 },
        { originalStartLineNumber: 5, originalEndLineNumber: 0, modifiedStartLineNumber: 8, modifiedEndLineNumber: 8 },
      ]),
    ).toEqual({ added: 5, removed: 2 });
  });
});
