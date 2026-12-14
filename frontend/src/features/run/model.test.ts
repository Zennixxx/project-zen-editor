import { describe, expect, it } from 'vitest';
import {
  defaultRunTask,
  findNearestProject,
  formatCommand,
  languageFor,
  parseTasks,
  quoteArg,
  resolveCsharpProject,
  RUN_LANGUAGES,
  runTitle,
  RunError,
  settingString,
  shellKind,
  solutionProjects,
  substitute,
  type RunEnv,
  type VariableContext,
} from './model';

const context: VariableContext = {
  file: 'C:\\work\\app\\src\\main.py',
  folder: 'C:\\work\\app',
  config: (key) => (key === 'python.interpreterPath' ? 'C:\\venv\\python.exe' : undefined),
};

describe('shellKind', () => {
  it('maps shell ids to a quoting family', () => {
    expect(shellKind('pwsh')).toBe('powershell');
    expect(shellKind('powershell')).toBe('powershell');
    expect(shellKind('cmd')).toBe('cmd');
    expect(shellKind('gitbash')).toBe('posix');
    expect(shellKind('zsh')).toBe('posix');
  });
});

describe('quoteArg', () => {
  it('leaves plain arguments alone', () => {
    expect(quoteArg('C:\\src\\main.py', 'powershell')).toBe('C:\\src\\main.py');
    expect(quoteArg('--project', 'posix')).toBe('--project');
  });

  it('quotes per shell', () => {
    expect(quoteArg("it's here", 'powershell')).toBe("'it''s here'");
    expect(quoteArg('a b', 'cmd')).toBe('"a b"');
    expect(quoteArg('say "hi"', 'cmd')).toBe('"say \\"hi\\""');
    expect(quoteArg("it's here", 'posix')).toBe(`'it'\\''s here'`);
    expect(quoteArg('C:\\a\\b.py', 'posix')).toBe("'C:\\a\\b.py'");
    expect(quoteArg('', 'posix')).toBe("''");
    expect(quoteArg('a,b', 'powershell')).toBe("'a,b'");
  });
});

describe('formatCommand', () => {
  const invocation = { title: 'x', command: 'C:\\Program Files\\Python\\python.exe', args: ['C:\\my src\\main.py'], cwd: '' };

  it('uses the call operator for a quoted program in PowerShell', () => {
    expect(formatCommand(invocation, 'powershell')).toBe("& 'C:\\Program Files\\Python\\python.exe' 'C:\\my src\\main.py'");
  });

  it('quotes for cmd and posix shells', () => {
    expect(formatCommand(invocation, 'cmd')).toBe('"C:\\Program Files\\Python\\python.exe" "C:\\my src\\main.py"');
    expect(formatCommand({ ...invocation, command: 'python3', args: ['/a b/m.py'] }, 'posix')).toBe("python3 '/a b/m.py'");
  });

  it('types a raw task command as it is', () => {
    expect(formatCommand({ title: 't', command: 'npm run build', args: ['a b'], cwd: '', rawCommand: true }, 'powershell')).toBe("npm run build 'a b'");
  });
});

describe('substitute', () => {
  it('replaces the supported variables', () => {
    const result = substitute('${config:python.interpreterPath} ${file} ${fileDirname} ${fileBasenameNoExtension} ${fileBasename} ${workspaceFolder}', context);
    expect(result.text).toBe('C:\\venv\\python.exe C:\\work\\app\\src\\main.py C:\\work\\app\\src main main.py C:\\work\\app');
    expect(result.missing).toEqual([]);
  });

  it('falls back to python for an unset interpreter', () => {
    expect(substitute('${config:python.interpreterPath}', { ...context, config: () => undefined }).text).toBe('python');
  });

  it('reports variables it cannot resolve', () => {
    const result = substitute('${file} ${unknown} ${config:other}', { ...context, file: null });
    expect(result.text).toBe('${file} ${unknown} ${config:other}');
    expect(result.missing).toEqual(['${file}', '${unknown}', '${config:other}']);
  });
});

describe('parseTasks', () => {
  it('reads tasks from JSONC', () => {
    const { tasks, problems } = parseTasks(`{
      // comment
      "tasks": [
        { "label": "serve", "command": "python", "args": ["-m", "http.server"], "group": "run", },
        { "label": "build", "command": "make", "cwd": "sub", "group": "build" },
        { "label": "plain", "command": "echo" }
      ]
    }`);
    expect(problems).toEqual([]);
    expect(tasks).toEqual([
      { label: 'serve', command: 'python', args: ['-m', 'http.server'], cwd: undefined, group: 'run' },
      { label: 'build', command: 'make', args: [], cwd: 'sub', group: 'build' },
      { label: 'plain', command: 'echo', args: [], cwd: undefined, group: undefined },
    ]);
    expect(defaultRunTask(tasks)?.label).toBe('serve');
  });

  it('skips invalid entries and reports them', () => {
    const { tasks, problems } = parseTasks('{ "tasks": [ { "label": "a" }, { "label": "b", "command": "x", "args": [1] }, 5 ] }');
    expect(tasks.map((task) => task.label)).toEqual(['b']);
    expect(problems).toHaveLength(3);
  });

  it('copes with empty and malformed text', () => {
    expect(parseTasks('')).toEqual({ tasks: [], problems: [] });
    expect(parseTasks('{ "tasks": ').problems.length).toBeGreaterThan(0);
    expect(parseTasks('{ "tasks": 1 }').problems).toEqual(['"tasks" must be an array']);
    expect(parseTasks('[]').tasks).toEqual([]);
  });
});

describe('settingString', () => {
  it('prefers the workspace over the user value', () => {
    const sources = { user: '{ "python.interpreterPath": "u" }', workspace: '{ "python.interpreterPath": "w" }' };
    expect(settingString(sources, 'python.interpreterPath')).toBe('w');
    expect(settingString({ ...sources, workspace: '{}' }, 'python.interpreterPath')).toBe('u');
    expect(settingString({ user: '{}', workspace: '{}' }, 'python.interpreterPath')).toBeUndefined();
  });
});

describe('findNearestProject', () => {
  const tree: Record<string, string[]> = { 'C:\\w\\app\\src': ['a.cs'], 'C:\\w\\app': ['App.csproj', 'x.sln'], 'C:\\w': ['Other.csproj'] };
  const list = (dir: string) => Promise.resolve(tree[dir] ?? []);

  it('walks up to the workspace folder', async () => {
    expect(await findNearestProject('C:\\w\\app\\src', 'C:\\w\\app', list)).toBe('C:\\w\\app\\App.csproj');
  });

  it('does not leave the workspace folder', async () => {
    expect(await findNearestProject('C:\\w\\app\\src', 'C:\\w\\app\\src', list)).toBeNull();
  });
});

describe('solutionProjects', () => {
  it('lists the projects of a .sln', () => {
    const text = 'Project("{FAE04EC0}") = "Api", "src\\Api\\Api.csproj", "{1}"\nProject("{FAE04EC0}") = "Lib", "src\\Lib\\Lib.csproj", "{2}"';
    expect(solutionProjects('C:\\w\\x.sln', text)).toEqual(['C:\\w\\src\\Api\\Api.csproj', 'C:\\w\\src\\Lib\\Lib.csproj']);
  });

  it('lists the projects of a .slnx', () => {
    expect(solutionProjects('/w/x.slnx', '<Solution><Project Path="a/A.csproj" /></Solution>')).toEqual(['/w/a/A.csproj']);
  });
});

describe('run languages', () => {
  const env = (overrides: Partial<RunEnv> = {}): RunEnv => ({
    ...context,
    nearestProject: () => Promise.resolve('C:\\work\\app\\App.csproj'),
    chooseProject: () => Promise.resolve('C:\\work\\app\\Chosen.csproj'),
    defaultInterpreter: () => Promise.resolve('/w/.venv/bin/python'),
    ...overrides,
  });
  const python = RUN_LANGUAGES.find((language) => language.id === 'python');

  it('maps extensions to languages', () => {
    expect(languageFor('C:\\a\\Main.PY')?.id).toBe('python');
    expect(languageFor('/a/Program.cs')?.id).toBe('csharp');
    expect(languageFor('/a/readme.md')).toBeUndefined();
  });

  it('runs python with the configured interpreter', async () => {
    expect(await python?.resolve(env())).toEqual({ title: 'main.py', command: 'C:\\venv\\python.exe', args: [context.file], cwd: 'C:\\work\\app' });
  });

  it('falls back to python and resolves a relative interpreter against the workspace', async () => {
    expect((await python?.resolve(env({ config: () => undefined })))?.command).toBe('/w/.venv/bin/python');
    expect((await python?.resolve(env({ config: () => '.venv\\Scripts\\python.exe' })))?.command).toBe('C:\\work\\app\\.venv\\Scripts\\python.exe');
    expect((await python?.resolve(env({ config: () => 'python3' })))?.command).toBe('python3');
  });

  it('runs the nearest project for C#', async () => {
    expect(await resolveCsharpProject(env())).toEqual({
      title: 'App',
      command: 'dotnet',
      args: ['run', '--project', 'C:\\work\\app\\App.csproj'],
      cwd: 'C:\\work\\app',
    });
  });

  it('prefers the configured .csproj and asks for a project when a solution is configured', async () => {
    const configured = env({ config: (key) => (key === 'csharp.project' ? 'src\\Api\\Api.csproj' : undefined) });
    expect((await resolveCsharpProject(configured))?.args[2]).toBe('C:\\work\\app\\src\\Api\\Api.csproj');
    const solution = (nearest: string | null) => env({ config: (key) => (key === 'csharp.project' ? 'app.sln' : undefined), nearestProject: () => Promise.resolve(nearest) });
    expect((await resolveCsharpProject(solution('C:\\work\\app\\Near.csproj')))?.args[2]).toBe('C:\\work\\app\\Near.csproj');
    expect((await resolveCsharpProject(solution(null)))?.args[2]).toBe('C:\\work\\app\\Chosen.csproj');
  });

  it('fails without a project', async () => {
    await expect(resolveCsharpProject(env({ nearestProject: () => Promise.resolve(null) }))).rejects.toBeInstanceOf(RunError);
  });
});

describe('runTitle', () => {
  it('describes the button', () => {
    expect(runTitle('a.py', [])).toBe('Run Python File');
    expect(runTitle('a.txt', [])).toBeNull();
    expect(runTitle('a.txt', [{ label: 'go', command: 'x', args: [], group: 'run' }])).toBe('Run Task: go');
  });
});
