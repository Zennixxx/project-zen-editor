import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_KEYBINDINGS } from './defaultKeybindings';
import { fuzzyScore } from './fuzzy';
import { KeybindingResolver } from './keybindings';
import { allCommands, commandLabel, executeCommand, registerCommand } from './registry';
import { mergeKeybindings } from './userKeybindings';

describe('Stage 1 DoD: command palette and keybindings with when-contexts', () => {
  it('filters commands via fuzzyScore and executes the matched command', async () => {
    const ran = vi.fn();
    const disposeA = registerCommand({ id: 'workbench.toggleZen', title: 'Toggle Zen Mode', category: 'View', run: ran });
    const disposeB = registerCommand({ id: 'workbench.resetLayout', title: 'Reset Layout', category: 'View', run: vi.fn() });

    try {
      const scored = allCommands()
        .map((cmd) => ({ cmd, score: fuzzyScore('zen', commandLabel(cmd)) }))
        .filter((x): x is { cmd: typeof x.cmd; score: number } => x.score !== null)
        .sort((a, b) => b.score - a.score);

      expect(scored[0]?.cmd.id).toBe('workbench.toggleZen');
      executeCommand(scored[0]!.cmd.id);
      await Promise.resolve();
      expect(ran).toHaveBeenCalledTimes(1);
    } finally {
      disposeA();
      disposeB();
    }
  });

  it('isolates keybindings by when-context and supports chords and user overrides', () => {
    const merged = mergeKeybindings(DEFAULT_KEYBINDINGS, [
      { key: 'ctrl+b', command: '-workbench.toggleSidebar' },
      { key: 'ctrl+shift+b', command: 'workbench.toggleSidebar' },
    ]);
    const resolver = new KeybindingResolver(merged);

    // Removed default no longer fires; new override fires.
    expect(resolver.press('ctrl+b', {})).toEqual({ kind: 'none' });
    expect(resolver.press('ctrl+shift+b', {})).toEqual({ kind: 'run', command: 'workbench.toggleSidebar' });

    // Terminal focus vs editor focus isolation.
    expect(resolver.press('ctrl+f', { terminalFocus: false })).toEqual({ kind: 'none' });
    expect(resolver.press('ctrl+f', { terminalFocus: true })).toEqual({ kind: 'run', command: 'terminal.find' });
    expect(resolver.press('f9', { editorTextFocus: false })).toEqual({ kind: 'none' });
    expect(resolver.press('f9', { editorTextFocus: true })).toEqual({ kind: 'run', command: 'debug.toggleBreakpoint' });

    // Chord execution: Ctrl+K Z -> Toggle Zen Mode.
    expect(resolver.press('ctrl+k', {})).toEqual({ kind: 'chord' });
    expect(resolver.press('z', {})).toEqual({ kind: 'run', command: 'workbench.toggleZen' });
  });
});
