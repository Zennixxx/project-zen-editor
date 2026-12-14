import { useContextKeys } from '../../commands/context';
import { executeCommand, registerCommand, type Command } from '../../commands/registry';
import { listShells, type Shell } from '../../services/terminal';
import { currentConfig } from '../../store/config';
import { openPicker } from '../../store/overlays';
import { useSettings } from '../../store/settings';
import { getDock } from '../../workbench/dockInstance';
import { getInstance, hasViewport } from './instances';
import { activeSession, killSession, newTerminal, openFind, requestTerminalFocus, splitTerminal, startRename, useTerminals } from './store';

const DEFAULT_SHELL_SETTING = 'terminal.defaultShell';

const MOUNT_WAIT_MS = 60;

// A freshly revealed view mounts a moment later; its size is needed to create the session at the right width.
export async function showTerminal(): Promise<void> {
  await getDock()?.reveal('terminal');
  if (!hasViewport()) await new Promise((resolve) => setTimeout(resolve, MOUNT_WAIT_MS));
}

/** Opens a terminal in `cwd` and brings the Terminal view forward. */
export async function openTerminalAt(cwd: string): Promise<void> {
  await showTerminal();
  await newTerminal({ cwd });
}

export async function availableShells(): Promise<Shell[]> {
  const known = useTerminals.getState().shells;
  return known.length > 0 ? known : listShells();
}

export async function pickShell(placeholder: string, onPick: (shell: Shell) => void): Promise<void> {
  const shells = await availableShells();
  const current = currentConfig().terminalDefaultShell || shells[0]?.id;
  openPicker(
    placeholder,
    shells.map((shell) => ({ label: shell.name, description: shell.path, detail: shell.id === current ? 'Default' : undefined, run: () => onPick(shell) })),
    Math.max(
      0,
      shells.findIndex((shell) => shell.id === current),
    ),
  );
}

export const selectDefaultShell = (): Promise<void> => pickShell('Select the default shell', (shell) => useSettings.getState().setValue([DEFAULT_SHELL_SETTING], shell.id));

const COMMANDS: Command[] = [
  {
    id: 'terminal.new',
    category: 'Terminal',
    title: 'Create New Terminal',
    run: async () => {
      await showTerminal();
      await newTerminal();
    },
  },
  {
    id: 'terminal.toggle',
    category: 'Terminal',
    title: 'Toggle Terminal',
    run: async () => {
      if (useContextKeys.getState().terminalFocus) {
        executeCommand('workbench.togglePanel');
        return;
      }
      await showTerminal();
      requestTerminalFocus();
    },
  },
  {
    id: 'terminal.split',
    category: 'Terminal',
    title: 'Split Terminal',
    run: async () => {
      await showTerminal();
      await splitTerminal();
    },
  },
  {
    id: 'terminal.kill',
    category: 'Terminal',
    title: 'Kill the Active Terminal',
    run: async () => {
      const session = activeSession();
      if (session) await killSession(session.id);
    },
  },
  {
    id: 'terminal.rename',
    category: 'Terminal',
    title: 'Rename the Active Terminal',
    run: () => {
      const session = activeSession();
      if (session) startRename(session.id);
    },
  },
  {
    id: 'terminal.find',
    category: 'Terminal',
    title: 'Find in Terminal',
    run: () => {
      const session = activeSession();
      if (session) openFind(session.id);
    },
  },
  {
    id: 'terminal.clear',
    category: 'Terminal',
    title: 'Clear the Active Terminal',
    run: () => {
      const session = activeSession();
      if (session) getInstance(session.id)?.term.clear();
    },
  },
  {
    id: 'terminal.selectShell',
    category: 'Terminal',
    title: 'New Terminal with Shell…',
    run: async () => {
      await showTerminal();
      await pickShell('Select the shell for the new terminal', (shell) => void newTerminal({ shellId: shell.id }));
    },
  },
  {
    id: 'terminal.selectDefaultShell',
    category: 'Terminal',
    title: 'Select Default Shell…',
    run: selectDefaultShell,
  },
];

export function registerTerminalCommands(): () => void {
  const disposers = COMMANDS.map(registerCommand);
  return () => disposers.forEach((dispose) => dispose());
}
