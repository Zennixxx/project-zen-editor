import { registerCommand, type Command } from '../../commands/registry';
import { notify } from '../../store/notifications';
import { openPicker } from '../../store/overlays';
import { chooseInterpreter, chooseProject } from './pickers';
import { restartServer } from './manager';
import { useLsp } from './store';

function restartLanguageServer(): void {
  const { servers, order } = useLsp.getState();
  const list = order.flatMap((id) => (servers[id] ? [servers[id]] : []));
  if (list.length === 0) {
    notify('info', 'No language servers available');
    return;
  }
  openPicker(
    'Restart Language Server',
    list.map((server) => ({ label: server.name, description: (server.languages ?? []).join(', '), detail: server.state, run: () => void restartServer(server.id) })),
  );
}

const COMMANDS: Command[] = [
  { id: 'lsp.selectInterpreter', category: 'Python', title: 'Select Interpreter', run: chooseInterpreter },
  { id: 'lsp.selectProject', category: 'C#', title: 'Select Project', run: chooseProject },
  { id: 'lsp.restartServer', category: 'Language', title: 'Restart Language Server', run: restartLanguageServer },
];

export function registerLspCommands(): () => void {
  const disposers = COMMANDS.map(registerCommand);
  return () => disposers.forEach((dispose) => dispose());
}
