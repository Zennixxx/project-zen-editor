import { compileGlobs } from '../explorer/glob';

export type Severity = 'error' | 'warning' | 'info' | 'hint';

export interface Problem {
  /** Monaco URI string of the document. */
  uri: string;
  /** File system path, as the editor knows the file. */
  path: string;
  /** Marker owner, e.g. `lsp:ruff`. */
  owner: string;
  severity: Severity;
  message: string;
  source: string;
  code: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface ProblemGroup {
  path: string;
  name: string;
  dir: string;
  problems: Problem[];
}

export type SeverityToggles = Record<Severity, boolean>;

export interface ProblemFilter {
  text: string;
  severities: SeverityToggles;
}

export const ALL_SEVERITIES: SeverityToggles = { error: true, warning: true, info: true, hint: true };

/** Numeric values of Monaco's `MarkerSeverity`. */
export function severityOfMarker(value: number): Severity {
  if (value >= 8) return 'error';
  if (value >= 4) return 'warning';
  if (value >= 2) return 'info';
  return 'hint';
}

const RANK: Record<Severity, number> = { error: 0, warning: 1, info: 2, hint: 3 };

const nameOf = (path: string): string => path.slice(path.search(/[^\\/]*$/));

function relativePath(folder: string, path: string): string {
  const inside = folder && path.toLowerCase().startsWith(folder.toLowerCase()) ? path.slice(folder.length) : path;
  return inside.replace(/^[\\/]/, '').replaceAll('\\', '/');
}

const isGlob = (term: string): boolean => /[*?{]/.test(term);

type Matcher = (problem: Problem, relative: string) => boolean;

function compileTerm(term: string): Matcher {
  if (isGlob(term)) {
    const test = compileGlobs([term.startsWith('**/') || term.includes('/') ? term : `**/${term}`]);
    return (_problem, relative) => test(relative);
  }
  const needle = term.toLowerCase();
  return (problem, relative) => [problem.message, problem.source, problem.code, relative].some((field) => field.toLowerCase().includes(needle));
}

/** Terms are comma separated; `!term` excludes. A problem must match one of the includes and none of the excludes. */
export function compileFilter(text: string): Matcher {
  const terms = text
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean);
  const include = terms.filter((term) => !term.startsWith('!')).map(compileTerm);
  const exclude = terms
    .filter((term) => term.startsWith('!') && term.length > 1)
    .map((term) => term.slice(1))
    .map(compileTerm);
  return (problem, relative) => (include.length === 0 || include.some((match) => match(problem, relative))) && !exclude.some((match) => match(problem, relative));
}

function compareProblems(a: Problem, b: Problem): number {
  return RANK[a.severity] - RANK[b.severity] || a.line - b.line || a.column - b.column;
}

/** Filtered problems grouped by file: files by name, problems by position within a severity class. */
export function groupProblems(problems: readonly Problem[], filter: ProblemFilter, folder: string): ProblemGroup[] {
  const matches = compileFilter(filter.text);
  const groups = new Map<string, ProblemGroup>();
  for (const problem of problems) {
    if (!filter.severities[problem.severity]) continue;
    if (!matches(problem, relativePath(folder, problem.path))) continue;
    let group = groups.get(problem.path);
    if (!group) {
      group = { path: problem.path, name: nameOf(problem.path), dir: relativePath(folder, problem.path.slice(0, problem.path.length - nameOf(problem.path).length)).replace(/\/$/, ''), problems: [] };
      groups.set(problem.path, group);
    }
    group.problems.push(problem);
  }
  const sorted = [...groups.values()];
  sorted.forEach((group) => group.problems.sort(compareProblems));
  return sorted.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

export interface ProblemCounts {
  error: number;
  warning: number;
  info: number;
  hint: number;
}

export function countProblems(problems: readonly Problem[]): ProblemCounts {
  const counts: ProblemCounts = { error: 0, warning: 0, info: 0, hint: 0 };
  for (const problem of problems) counts[problem.severity] += 1;
  return counts;
}

