import { dotnetProjects, pythonInterpreters, type Interpreter } from '../../services/lsp';
import { notify } from '../../store/notifications';
import { openPicker, type PickerItem } from '../../store/overlays';
import { useSettings } from '../../store/settings';
import { INTERPRETER_SETTING, PROJECT_SETTING, stringSetting } from './settings';
import { useLsp } from './store';
import { pathKey } from './uri';
import { setWorkspaceSetting } from './workspaceSettings';

const KIND_GROUPS: Record<string, string> = { venv: 'Virtual environments', conda: 'Conda', path: 'PATH' };
const ABSOLUTE_PATH = /^([A-Za-z]:[\\/]|\\\\|\/)/;

export const currentInterpreter = (): string => stringSetting(useSettings.getState().sources, INTERPRETER_SETTING);
export const currentProject = (): string => stringSetting(useSettings.getState().sources, PROJECT_SETTING);

export async function loadInterpreters(): Promise<Interpreter[]> {
  const interpreters = await pythonInterpreters();
  useLsp.setState({ interpreters });
  return interpreters;
}

export async function chooseInterpreter(): Promise<void> {
  let interpreters: Interpreter[];
  try {
    interpreters = await loadInterpreters();
  } catch (error) {
    notify('error', 'Could not find Python interpreters', String(error).replace(/^Error: /, ''));
    return;
  }
  const current = currentInterpreter();
  const items: PickerItem[] = [
    { label: 'Auto-detect', description: 'Use .venv, venv, conda or PATH', detail: current ? undefined : 'Current', run: () => setWorkspaceSetting(INTERPRETER_SETTING, undefined) },
    ...interpreters.map((interpreter) => ({
      group: KIND_GROUPS[interpreter.kind] ?? 'Other',
      label: interpreter.label || `Python ${interpreter.version}`,
      description: interpreter.path,
      detail: current && pathKey(current) === pathKey(interpreter.path) ? 'Current' : undefined,
      run: () => setWorkspaceSetting(INTERPRETER_SETTING, interpreter.path),
    })),
  ];
  openPicker('Select Python Interpreter', items, 0, {
    create: (query) => (ABSOLUTE_PATH.test(query) ? { label: `Use ${query}`, description: 'Interpreter path', run: () => setWorkspaceSetting(INTERPRETER_SETTING, query) } : null),
    empty: 'Type the absolute path of an interpreter',
  });
}

export async function chooseProject(): Promise<void> {
  let projects: string[];
  try {
    projects = await dotnetProjects();
  } catch (error) {
    notify('error', 'Could not find .NET projects', String(error).replace(/^Error: /, ''));
    return;
  }
  if (projects.length === 0) {
    notify('info', 'No .sln or .csproj found', 'Open a folder that contains a solution or project.');
    return;
  }
  const current = currentProject();
  openPicker(
    'Select the project to load',
    projects.map((project) => ({
      label: project.slice(project.lastIndexOf('/') + 1),
      description: project.includes('/') ? project.slice(0, project.lastIndexOf('/')) : '.',
      detail: project === current ? 'Current' : undefined,
      run: () => setWorkspaceSetting(PROJECT_SETTING, project),
    })),
    Math.max(0, projects.indexOf(current)),
  );
}
