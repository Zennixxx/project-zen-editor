import { describe, expect, it } from 'vitest';
import type { Keybinding } from './keybindings';
import { findConflicts, mergeKeybindings, type UserKeybindingEntry } from './userKeybindings';

describe('userKeybindings', () => {
  const defaults: Keybinding[] = [
    { key: 'ctrl+s', command: 'file.save' },
    { key: 'ctrl+p', command: 'workbench.quickOpen' },
    { key: 'ctrl+b', command: 'workbench.toggleSidebar' },
    { key: 'ctrl+f', command: 'terminal.find', when: 'terminalFocus' },
  ];

  it('merges defaults with no overrides', () => {
    const merged = mergeKeybindings(defaults, []);
    expect(merged).toHaveLength(4);
    expect(merged.every((m) => m.source === 'default')).toBe(true);
  });

  it('overrides an existing default binding', () => {
    const overrides: UserKeybindingEntry[] = [{ key: 'ctrl+alt+s', command: 'file.save' }];
    const merged = mergeKeybindings(defaults, overrides);
    const saveBinding = merged.find((m) => m.command === 'file.save');
    expect(saveBinding?.key).toBe('ctrl+alt+s');
    expect(saveBinding?.source).toBe('user');
  });

  it('removes a default binding with -command', () => {
    const overrides: UserKeybindingEntry[] = [{ key: '', command: '-workbench.toggleSidebar' }];
    const merged = mergeKeybindings(defaults, overrides);
    expect(merged.find((m) => m.command === 'workbench.toggleSidebar')).toBeUndefined();
    expect(merged).toHaveLength(3);
  });

  it('removes a specific key with -command and key', () => {
    const overrides: UserKeybindingEntry[] = [{ key: 'ctrl+p', command: '-workbench.quickOpen' }];
    const merged = mergeKeybindings(defaults, overrides);
    expect(merged.find((m) => m.command === 'workbench.quickOpen')).toBeUndefined();
  });

  it('adds a brand new user command', () => {
    const overrides: UserKeybindingEntry[] = [{ key: 'ctrl+k ctrl+m', command: 'custom.myCommand' }];
    const merged = mergeKeybindings(defaults, overrides);
    const custom = merged.find((m) => m.command === 'custom.myCommand');
    expect(custom?.key).toBe('ctrl+k ctrl+m');
    expect(custom?.source).toBe('user');
  });

  it('detects keybinding conflicts', () => {
    const merged = mergeKeybindings(defaults, [{ key: 'ctrl+s', command: 'custom.otherSave' }]);
    const conflicts = findConflicts(merged, 'ctrl+s', undefined, 'custom.otherSave');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]?.command).toBe('file.save');
  });
});
