import { describe, expect, it } from 'vitest';
import { ALL_SEVERITIES, countProblems, groupProblems, severityOfMarker, type Problem } from './problemsModel';

function problem(path: string, line: number, severity: Problem['severity'], message = 'msg', source = 'ruff', code = ''): Problem {
  return { uri: path, path, owner: 'lsp:ruff', severity, message, source, code, line, column: 1, endLine: line, endColumn: 2 };
}

const FOLDER = 'C:\\work\\app';
const ALL = [
  problem('C:\\work\\app\\src\\b.py', 9, 'warning', 'unused import', 'ruff', 'F401'),
  problem('C:\\work\\app\\src\\b.py', 3, 'error', 'undefined name', 'basedpyright'),
  problem('C:\\work\\app\\tests\\a.py', 1, 'info', 'hint text'),
  problem('C:\\work\\app\\main.cs', 5, 'error', 'CS1002'),
];

describe('severityOfMarker', () => {
  it('maps Monaco severities', () => {
    expect([8, 4, 2, 1].map(severityOfMarker)).toEqual(['error', 'warning', 'info', 'hint']);
  });
});

describe('groupProblems', () => {
  it('groups by file, sorted by name, errors before warnings', () => {
    const groups = groupProblems(ALL, { text: '', severities: ALL_SEVERITIES }, FOLDER);
    expect(groups.map((group) => group.name)).toEqual(['a.py', 'b.py', 'main.cs']);
    expect(groups[1]?.problems.map((item) => item.severity)).toEqual(['error', 'warning']);
    expect(groups[1]?.dir).toBe('src');
  });

  it('filters by severity', () => {
    const groups = groupProblems(ALL, { text: '', severities: { ...ALL_SEVERITIES, error: false } }, FOLDER);
    expect(groups.flatMap((group) => group.problems).map((item) => item.severity)).not.toContain('error');
  });

  it('filters by text in message, source or code', () => {
    const names = (text: string) => groupProblems(ALL, { text, severities: ALL_SEVERITIES }, FOLDER).flatMap((group) => group.problems.map((item) => item.message));
    expect(names('F401')).toEqual(['unused import']);
    expect(names('basedpyright')).toEqual(['undefined name']);
  });

  it('supports globs and negation', () => {
    const files = (text: string) => groupProblems(ALL, { text, severities: ALL_SEVERITIES }, FOLDER).map((group) => group.name);
    expect(files('**/*.cs')).toEqual(['main.cs']);
    expect(files('*.py, !**/tests/**')).toEqual(['b.py']);
    expect(files('!**/*.py')).toEqual(['main.cs']);
  });
});

describe('countProblems', () => {
  it('counts per severity', () => {
    expect(countProblems(ALL)).toEqual({ error: 2, warning: 1, info: 1, hint: 0 });
  });
});
