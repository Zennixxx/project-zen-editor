import { registerCommand, type Command } from '../../commands/registry';
import { useActiveEditor } from '../editor/activeEditor';
import { pickTask, runDefault, runFile, runProject, stopRun } from './run';
import { followTasks } from './store';

const activePath = (): string | null => useActiveEditor.getState().path;

const COMMANDS: Command[] = [
  { id: 'run.run', category: 'Run', title: 'Run', run: () => runDefault(activePath()) },
  { id: 'run.runFile', category: 'Run', title: 'Run Current File', run: () => runFile(activePath()) },
  { id: 'run.runProject', category: 'Run', title: 'Run Project', run: () => runProject(activePath()) },
  { id: 'run.runTask', category: 'Run', title: 'Run Task…', run: () => pickTask(activePath()) },
  { id: 'run.stop', category: 'Run', title: 'Stop Running', run: stopRun },
];

export function registerRunCommands(): () => void {
  const disposers = [...COMMANDS.map(registerCommand), followTasks()];
  return () => disposers.forEach((dispose) => dispose());
}
