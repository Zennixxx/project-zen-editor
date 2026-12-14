import { notify } from '../../store/notifications';
import { openPicker } from '../../store/overlays';
import { useSettings } from '../../store/settings';
import { useWorkspace } from '../../store/workspace';
import { listDir, readFile } from '../../services/files';
import { pythonInterpreters } from '../../services/lsp';
import { renameTerminal, writeTerminal } from '../../services/terminal';
import { saveAll } from '../editor/documents';
import { baseName, parentOf } from '../explorer/store';
import { showTerminal } from '../terminal/commands';
import { killSession, newTerminal, useTerminals } from '../terminal/store';
import {
  defaultRunTask,
  findNearestProject,
  formatCommand,
  languageFor,
  resolveCsharpProject,
  resolvePath,
  RunError,
  settingString,
  shellKind,
  solutionProjects,
  substitute,
  type Invocation,
  type RunEnv,
  type Task,
} from './model';
import { loadTasks } from './store';

const STOP_SIGNAL = '\x03';

let runSession: string | null = null;
// Launches are serialized so a quick second run never races the kill of the first.
let queue: Promise<void> = Promise.resolve();

function pickProject(solution: string, projects: string[]): Promise<string | null> {
  if (projects.length === 1) return Promise.resolve(projects[0] ?? null);
  return new Promise((resolve) => {
    openPicker(
      `Select the project to run from ${baseName(solution)}`,
      projects.map((project) => ({ label: baseName(project), description: project, run: () => resolve(project) })),
      0,
      { empty: 'No projects found in the solution' },
    );
  });
}

function createEnv(file: string | null): RunEnv {
  const folder = useWorkspace.getState().folder;
  const listNames = async (dir: string): Promise<string[]> => {
    try {
      return (await listDir(dir)).filter((entry) => !entry.isDir).map((entry) => entry.name);
    } catch {
      return [];
    }
  };
  return {
    file,
    folder,
    config: (key) => settingString(useSettings.getState().sources, key),
    nearestProject: () => findNearestProject(file ? parentOf(file) : folder, folder, listNames),
    defaultInterpreter: async () => (await pythonInterpreters())[0]?.path ?? 'python',
    chooseProject: async (solution) => {
      const projects = solutionProjects(solution, (await readFile(solution)).text);
      return projects.length > 0 ? pickProject(solution, projects) : null;
    },
  };
}

function taskInvocation(task: Task, env: RunEnv): Invocation {
  const missing: string[] = [];
  const apply = (text: string): string => {
    const result = substitute(text, env);
    missing.push(...result.missing);
    return result.text;
  };
  const command = apply(task.command);
  const args = task.args.map(apply);
  const cwd = task.cwd ? resolvePath(env.folder, apply(task.cwd)) : env.folder;
  if (missing.length > 0) throw new RunError(`Task "${task.label}" uses ${[...new Set(missing)].join(', ')}, which cannot be resolved here.`);
  return { title: task.label, command, args, cwd, rawCommand: true };
}

async function start(invocation: Invocation): Promise<void> {
  await saveAll();
  await showTerminal();
  const previous = runSession;
  runSession = null;
  // The shell cannot be asked whether a command is still running, so a rerun always starts a clean session.
  if (previous && useTerminals.getState().sessions.some((session) => session.id === previous)) await killSession(previous);
  const info = await newTerminal({ cwd: invocation.cwd || undefined });
  if (!info) return;
  runSession = info.id;
  const title = `Run: ${invocation.title}`;
  await renameTerminal(info.id, title);
  useTerminals.setState((state) => ({ sessions: state.sessions.map((session) => (session.id === info.id ? { ...session, title } : session)) }));
  await writeTerminal(info.id, `${formatCommand(invocation, shellKind(info.shellId))}\r`);
}

function launch(resolve: () => Promise<Invocation | null>): Promise<void> {
  queue = queue
    .then(async () => {
      const invocation = await resolve();
      if (invocation) await start(invocation);
    })
    .catch((error: unknown) => {
      if (error instanceof RunError) notify('warning', 'Cannot run', error.message);
      else notify('error', 'Could not run', String(error).replace(/^Error: /, ''));
    });
  return queue;
}

function noFolder(): boolean {
  if (useWorkspace.getState().folder) return false;
  notify('info', 'Nothing to run', 'Open a folder first.');
  return true;
}

function runTask(task: Task, file: string | null): Promise<void> {
  return launch(async () => taskInvocation(task, createEnv(file)));
}

/** Runs the language command of `path`; C# resolves to its project. */
export function runFile(path: string | null): Promise<void> {
  if (noFolder()) return Promise.resolve();
  const language = path ? languageFor(path) : undefined;
  if (!language) {
    notify('info', 'Nothing to run', path ? `There is no run command for ${baseName(path)}.` : 'Open a Python or C# file.');
    return Promise.resolve();
  }
  return launch(() => language.resolve(createEnv(path)));
}

/** The ▶ action: the default `run` task when `.zen/tasks.json` has one, otherwise the file's own command. */
export async function runDefault(path: string | null): Promise<void> {
  if (noFolder()) return;
  const task = defaultRunTask((await loadTasks()).tasks);
  await (task ? runTask(task, path) : runFile(path));
}

export function runProject(path: string | null): Promise<void> {
  if (noFolder()) return Promise.resolve();
  return launch(async () => {
    const env = createEnv(path);
    try {
      return await resolveCsharpProject(env);
    } catch (error) {
      // Without a C# project, a task named as the default is the project's way to run.
      const task = defaultRunTask((await loadTasks()).tasks);
      if (task && error instanceof RunError) return taskInvocation(task, env);
      throw error;
    }
  });
}

export async function pickTask(path: string | null): Promise<void> {
  if (noFolder()) return;
  const { tasks, problems } = await loadTasks();
  if (tasks.length === 0) {
    notify('info', 'No tasks', problems[0] ?? 'Define tasks in .zen/tasks.json.');
    return;
  }
  const preferred = defaultRunTask(tasks);
  openPicker(
    'Select the task to run',
    tasks.map((task) => ({
      label: task.label,
      description: [task.command, ...task.args].join(' '),
      detail: task === preferred ? 'Default' : task.group,
      run: () => void runTask(task, path),
    })),
  );
}

export async function stopRun(): Promise<void> {
  const session = useTerminals.getState().sessions.find((candidate) => candidate.id === runSession && !candidate.exited);
  if (!session) {
    notify('info', 'Nothing is running');
    return;
  }
  await writeTerminal(session.id, STOP_SIGNAL);
}
