import { describe, expect, it, vi } from 'vitest';
import { allCommands, commandLabel, executeCommand, registerCommand } from './registry';

describe('command registry', () => {
  it('registers, runs and removes a command', async () => {
    const run = vi.fn();
    const dispose = registerCommand({ id: 'test.run', title: 'Run', run });
    executeCommand('test.run');
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
    dispose();
    expect(allCommands().some((command) => command.id === 'test.run')).toBe(false);
  });

  it('does not throw on unknown commands', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(() => executeCommand('test.missing')).not.toThrow();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('prefixes the category in labels', () => {
    expect(commandLabel({ id: 'a', title: 'Toggle Panel', category: 'View', run: () => undefined })).toBe('View: Toggle Panel');
  });
});
