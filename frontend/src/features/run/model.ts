import { parse, printParseErrorCode, type ParseError } from 'jsonc-parser';
import { baseName, parentOf, separatorOf } from '../explorer/store';

export type ShellKind = 'powershell' | 'cmd' | 'posix';

/** Shell ids come from the Go side: `pwsh`, `powershell`, `cmd`, `gitbash` or the basename of a unix shell. */
export function shellKind(shellId: string): ShellKind {
  if (shellId === 'pwsh' || shellId === 'powershell') return 'powershell';
  return shellId === 'cmd' ? 'cmd' : 'posix';
}

// Arguments made only of these characters are passed to the shell as they are.
const SAFE_ARG: Record<ShellKind, RegExp> = {
  powershell: /^[\w+=:./\\-]+$/,
  cmd: /^[\w@+=:,./\\-]+$/,
  posix: /^[\w@+=:,./-]+$/,
};

export function quoteArg(arg: string, kind: ShellKind): string {
  if (SAFE_ARG[kind].test(arg)) return arg;
  switch (kind) {
    case 'powershell':
      // PowerShell treats the typographic quotes as quotes too.
      return `'${arg.replace(/['‘’‚‛]/g, (quote) => quote + quote)}'`;
    case 'cmd':
      return `"${arg.replace(/"/g, '\\"')}"`;
    case 'posix':
      return `'${arg.replace(/'/g, `'\\''`)}'`;
  }
}

export interface Invocation {
  /** Shown in the terminal tab as `Run: <title>`. */
  title: string;
  command: string;
  args: string[];
  cwd: string;
  /** The command is shell text (a task), so it is typed as it is; the arguments are still quoted. */
  rawCommand?: boolean;
}

export function formatCommand({ command, args, rawCommand }: Invocation, kind: ShellKind): string {
  const program = rawCommand ? command : quoteArg(command, kind);
  // A quoted program name is a string to PowerShell; the call operator makes it a command.
  const head = kind === 'powershell' && program !== command ? `& ${program}` : program;
  return [head, ...args.map((arg) => quoteArg(arg, kind))].join(' ');
}

export interface VariableContext {
  file: string | null;
  folder: string;
  config: (key: string) => string | undefined;
}

export interface Substituted {
  text: string;
  /** Variables that could not be resolved; they are left in the text. */
  missing: string[];
}

const VARIABLE = /\$\{([^}]+)\}/g;
const CONFIG_DEFAULTS: Record<string, string> = { 'python.interpreterPath': 'python' };

const stripExtension = (name: string): string => (name.lastIndexOf('.') > 0 ? name.slice(0, name.lastIndexOf('.')) : name);

function variableValue(name: string, { file, folder, config }: VariableContext): string | undefined {
  if (name.startsWith('config:')) {
    const key = name.slice('config:'.length);
    return config(key) || CONFIG_DEFAULTS[key];
  }
  switch (name) {
    case 'workspaceFolder':
      return folder || undefined;
    case 'file':
      return file ?? undefined;
    case 'fileDirname':
      return file ? parentOf(file) : undefined;
    case 'fileBasename':
      return file ? baseName(file) : undefined;
    case 'fileBasenameNoExtension':
      return file ? stripExtension(baseName(file)) : undefined;
    default:
      return undefined;
  }
}

/** Replaces `${file}`, `${workspaceFolder}`, `${fileDirname}`, `${fileBasename}`, `${fileBasenameNoExtension}` and `${config:key}`. */
export function substitute(text: string, context: VariableContext): Substituted {
  const missing: string[] = [];
  const result = text.replace(VARIABLE, (match, name: string) => {
    const value = variableValue(name, context);
    if (value === undefined) {
      if (!missing.includes(match)) missing.push(match);
      return match;
    }
    return value;
  });
  return { text: result, missing };
}

export type TaskGroup = 'run' | 'build';

export interface Task {
  label: string;
  command: string;
  args: string[];
  cwd?: string;
  group?: TaskGroup;
}

export interface ParsedTasks {
  tasks: Task[];
  problems: string[];
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((item): item is string => typeof item === 'string') ? (value as string[]) : null;
}

/** Tolerant JSONC parse of `.zen/tasks.json`: invalid entries are skipped and reported. */
export function parseTasks(text: string): ParsedTasks {
  const problems: string[] = [];
  if (!text.trim()) return { tasks: [], problems };
  const errors: ParseError[] = [];
  const root: unknown = parse(text, errors, { allowTrailingComma: true });
  for (const error of errors) problems.push(`JSON syntax: ${printParseErrorCode(error.error)}`);
  const list = isObject(root) ? root.tasks : undefined;
  if (list === undefined) return { tasks: [], problems: isObject(root) ? [...problems, '"tasks" is missing'] : problems };
  if (!Array.isArray(list)) return { tasks: [], problems: [...problems, '"tasks" must be an array'] };

  const tasks: Task[] = [];
  list.forEach((entry: unknown, index) => {
    if (!isObject(entry) || typeof entry.label !== 'string' || typeof entry.command !== 'string' || !entry.label || !entry.command) {
      problems.push(`Task #${index + 1} needs a "label" and a "command"`);
      return;
    }
    const args = entry.args === undefined ? [] : stringList(entry.args);
    if (!args) problems.push(`Task "${entry.label}": "args" must be an array of strings`);
    tasks.push({
      label: entry.label,
      command: entry.command,
      args: args ?? [],
      cwd: typeof entry.cwd === 'string' && entry.cwd ? entry.cwd : undefined,
      group: entry.group === 'run' || entry.group === 'build' ? entry.group : undefined,
    });
  });
  return { tasks, problems };
}

export const defaultRunTask = (tasks: readonly Task[]): Task | undefined => tasks.find((task) => task.group === 'run');

/** A setting from the user and workspace settings text; the workspace wins. */
export function settingString(sources: Record<'user' | 'workspace', string>, key: string): string | undefined {
  for (const text of [sources.workspace, sources.user]) {
    const value: unknown = parse(text, [], { allowTrailingComma: true });
    const entry = isObject(value) ? value[key] : undefined;
    if (typeof entry === 'string' && entry.trim()) return entry.trim();
  }
  return undefined;
}

export const isAbsolutePath = (path: string): boolean => /^([A-Za-z]:[\\/]|\\\\|\/)/.test(path);

export function joinPath(base: string, relative: string): string {
  const sep = separatorOf(base);
  return `${base.replace(/[\\/]+$/, '')}${sep}${relative.replace(/[\\/]+/g, sep)}`;
}

/** Resolves a setting or task path against the workspace folder. */
export const resolvePath = (folder: string, path: string): string => (isAbsolutePath(path) || !folder ? path : joinPath(folder, path));

function normalized(path: string): string {
  const text = path.replace(/\\/g, '/').replace(/\/+$/, '');
  return /^[A-Za-z]:/.test(text) ? text.toLowerCase() : text;
}

export function isInside(path: string, root: string): boolean {
  const [inner, outer] = [normalized(path), normalized(root)];
  return inner === outer || inner.startsWith(`${outer}/`);
}

export const samePath = (a: string, b: string): boolean => normalized(a) === normalized(b);

const PROJECT_FILE = /\.csproj$/i;
const SOLUTION_FILE = /\.(sln|slnx)$/i;

/** The first `.csproj` in `startDir` or the nearest parent, never leaving `root`. */
export async function findNearestProject(startDir: string, root: string, list: (dir: string) => Promise<string[]>): Promise<string | null> {
  let dir = startDir;
  for (;;) {
    const name = (await list(dir)).find((entry) => PROJECT_FILE.test(entry));
    if (name) return joinPath(dir, name);
    const parent = parentOf(dir);
    if (!parent || parent === dir || !root || !isInside(parent, root)) return null;
    dir = parent;
  }
}

/** Project paths listed in a `.sln` / `.slnx` file, resolved against its folder. */
export function solutionProjects(solution: string, text: string): string[] {
  const dir = parentOf(solution);
  const found = [...text.matchAll(/"([^"]+\.csproj)"/gi)].map((match) => resolvePath(dir, match[1] ?? ''));
  return [...new Set(found)];
}

export class RunError extends Error {}

/** What a language needs to turn a file into a command; the I/O is injected so the table stays plain data. */
export interface RunEnv extends VariableContext {
  nearestProject: () => Promise<string | null>;
  /** Asks which project of a solution to run; `null` when nothing was chosen. */
  chooseProject: (solution: string) => Promise<string | null>;
  /** The interpreter to use when `python.interpreterPath` is unset. */
  defaultInterpreter: () => Promise<string>;
}

export interface RunLanguage {
  id: string;
  /** Tail of the button title: "Run Python File". */
  label: string;
  extensions: string[];
  resolve: (env: RunEnv) => Promise<Invocation | null>;
}

async function pythonInterpreter(env: RunEnv): Promise<string> {
  const configured = env.config('python.interpreterPath');
  if (!configured) return env.defaultInterpreter();
  const { text } = substitute(configured, env);
  // A bare command name (`python3`) is looked up on PATH; anything with a separator is a path.
  return /[\\/]/.test(text) ? resolvePath(env.folder, text) : text;
}

/** The project `dotnet run` should start: the `csharp.project` setting, else the nearest `.csproj`. */
export async function resolveCsharpProject(env: RunEnv): Promise<Invocation | null> {
  let project: string | null = null;
  const configured = env.config('csharp.project');
  if (configured) {
    const path = resolvePath(env.folder, substitute(configured, env).text);
    if (PROJECT_FILE.test(path)) project = path;
    else if (SOLUTION_FILE.test(path)) {
      project = (await env.nearestProject()) ?? (await env.chooseProject(path));
      if (!project) return null;
    }
  }
  project ??= await env.nearestProject();
  if (!project) throw new RunError('No .csproj found next to the file or in a parent folder. Select a project in the status bar.');
  return { title: stripExtension(baseName(project)), command: 'dotnet', args: ['run', '--project', project], cwd: parentOf(project) };
}

/** Language to command table: a new language is a new row. */
export const RUN_LANGUAGES: RunLanguage[] = [
  {
    id: 'python',
    label: 'Python File',
    extensions: ['.py'],
    resolve: async (env) => {
      if (!env.file) throw new RunError('Open a Python file to run it.');
      return { title: baseName(env.file), command: await pythonInterpreter(env), args: [env.file], cwd: env.folder || parentOf(env.file) };
    },
  },
  { id: 'csharp', label: 'C# Project', extensions: ['.cs'], resolve: resolveCsharpProject },
];

export function languageFor(path: string): RunLanguage | undefined {
  const name = baseName(path).toLowerCase();
  return RUN_LANGUAGES.find((language) => language.extensions.some((extension) => name.endsWith(extension)));
}

/** Tooltip of the editor ▶ button, or null when the file has nothing to run. */
export function runTitle(path: string, tasks: readonly Task[]): string | null {
  const task = defaultRunTask(tasks);
  if (task) return `Run Task: ${task.label}`;
  const language = languageFor(path);
  return language ? `Run ${language.label}` : null;
}
