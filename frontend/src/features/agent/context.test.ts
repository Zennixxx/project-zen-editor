import { describe, expect, it } from 'vitest';
import type { Problem } from '../lsp/problemsModel';
import { addItem, buildContext, chipLabel, folderCandidates, problemsItem, selectionItem } from './context';

const problem = (over: Partial<Problem>): Problem => ({
  uri: 'file:///w/a.py',
  path: 'D:\\w\\a.py',
  owner: 'lsp',
  severity: 'error',
  message: 'bad',
  source: 'ruff',
  code: 'E1',
  line: 3,
  column: 5,
  endLine: 3,
  endColumn: 8,
  ...over,
});

describe('context items', () => {
  it('builds a selection chip and skips an empty selection', () => {
    expect(selectionItem('a.py', ' ', 1, 1)).toBeNull();
    const item = selectionItem('a.py', 'x = 1\ny = 2', 4, 5);
    expect(item).toEqual({ kind: 'selection', path: 'a.py', text: 'x = 1\ny = 2', startLine: 4, endLine: 5 });
    expect(item && chipLabel(item, '')).toBe('Selection · 2 lines');
  });

  it('lists problems errors first with workspace-relative paths', () => {
    const item = problemsItem([problem({ severity: 'warning', line: 1, message: 'w' }), problem({ line: 9, message: 'multi\nline' })], 'D:\\w');
    expect(item?.text).toBe('a.py:9:5 error [ruff E1] multi line\na.py:1:5 warning [ruff E1] w');
    expect(item && chipLabel(item, 'D:\\w')).toBe('Problems · 2');
    expect(problemsItem([], 'D:\\w')).toBeNull();
  });

  it('caps long problem lists', () => {
    const many = Array.from({ length: 80 }, (_, i) => problem({ line: i + 1 }));
    expect(problemsItem(many, '')?.text?.split('\n')).toHaveLength(51);
  });

  it('does not attach the same file twice, and keeps one problems snapshot', () => {
    const file = { kind: 'file', path: 'a.py' } as const;
    expect(addItem(addItem([], file), file)).toHaveLength(1);
    const first = { kind: 'problems', text: 'a' } as const;
    const second = { kind: 'problems', text: 'b' } as const;
    expect(addItem(addItem([], first), second)).toEqual([second]);
  });

  it('puts the active file first unless dismissed or already attached', () => {
    const chip = { kind: 'folder', path: 'src' } as const;
    expect(buildContext('a.py', true, [chip])).toEqual([{ kind: 'activeFile', path: 'a.py' }, chip]);
    expect(buildContext('a.py', false, [chip])).toEqual([chip]);
    expect(buildContext('a.py', true, [{ kind: 'file', path: 'a.py' }])).toEqual([{ kind: 'file', path: 'a.py' }]);
    expect(buildContext(null, true, [])).toEqual([]);
  });

  it('labels files and folders', () => {
    expect(chipLabel({ kind: 'file', path: 'D:\\w\\src\\a.py' }, 'D:\\w')).toBe('a.py');
    expect(chipLabel({ kind: 'folder', path: 'D:\\w\\src' }, 'D:\\w')).toBe('src/');
  });
});

describe('folderCandidates', () => {
  const files = [
    { path: 'D:\\w\\src\\orders\\service.py', rel: 'src/orders/service.py' },
    { path: 'D:\\w\\src\\orders\\repo.py', rel: 'src/orders/repo.py' },
    { path: 'D:\\w\\tests\\test_service.py', rel: 'tests/test_service.py' },
  ];

  it('derives each parent folder once, shallow first', () => {
    expect(folderCandidates(files, '', 10)).toEqual([
      { path: 'D:\\w\\src', rel: 'src' },
      { path: 'D:\\w\\tests', rel: 'tests' },
      { path: 'D:\\w\\src\\orders', rel: 'src/orders' },
    ]);
  });

  it('filters by the typed query and respects the limit', () => {
    expect(folderCandidates(files, 'ord', 10).map((folder) => folder.rel)).toEqual(['src/orders']);
    expect(folderCandidates(files, '', 1)).toHaveLength(1);
  });
});
