export interface Command {
  id: string;
  title: string;
  category?: string;
  when?: string;
  run: () => void | Promise<void>;
}

const commands = new Map<string, Command>();

/** Adds a command and returns the function that removes it. */
export function registerCommand(command: Command): () => void {
  commands.set(command.id, command);
  return () => commands.delete(command.id);
}

export function allCommands(): Command[] {
  return [...commands.values()];
}

export function commandLabel(command: Command): string {
  return command.category ? `${command.category}: ${command.title}` : command.title;
}

export function executeCommand(id: string): void {
  const command = commands.get(id);
  if (!command) {
    console.warn(`unknown command: ${id}`);
    return;
  }
  Promise.resolve()
    .then(command.run)
    .catch((error: unknown) => console.error(`command failed: ${id}`, error));
}
