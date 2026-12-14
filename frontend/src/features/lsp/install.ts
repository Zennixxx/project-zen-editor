import { copyText } from '../../services/files';
import { writeTerminal } from '../../services/terminal';
import type { LspServerStatus } from '../../services/events';
import { notify } from '../../store/notifications';
import { useWorkspace } from '../../store/workspace';
import { getDock } from '../../workbench/dockInstance';
import { newTerminal, requestTerminalFocus } from '../terminal/store';

const MOUNT_WAIT_MS = 80;

/** Types the command into a new terminal tab and brings the Terminal view forward. */
export async function runInTerminal(command: string): Promise<boolean> {
  await getDock()?.reveal('terminal');
  await new Promise((resolve) => setTimeout(resolve, MOUNT_WAIT_MS));
  const info = await newTerminal({ cwd: useWorkspace.getState().folder });
  if (!info) return false;
  await writeTerminal(info.id, `${command}\r`);
  requestTerminalFocus();
  return true;
}

/** The "server is not installed" toast: the command, a way to run it, and a retry once it finished. */
export function notifyMissing(status: LspServerStatus, retry: () => void): void {
  const command = status.installCommand;
  notify('warning', `${status.name} is not installed`, status.message || 'Completion, hover and diagnostics are unavailable.', {
    sticky: true,
    code: command || undefined,
    actions: command
      ? [
          {
            label: 'Run in terminal',
            primary: true,
            run: () =>
              void runInTerminal(command).then((started) => {
                if (started) notifyRetry(status, retry);
              }),
          },
          { label: 'Copy command', run: () => void copyText(command) },
        ]
      : undefined,
  });
}

function notifyRetry(status: LspServerStatus, retry: () => void): void {
  notify('info', `Installing ${status.name}`, 'When the command has finished, start the language server.', { sticky: true, actions: [{ label: 'Retry', primary: true, run: retry }] });
}
