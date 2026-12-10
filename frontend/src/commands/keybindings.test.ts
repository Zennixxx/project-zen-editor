import { describe, expect, it } from 'vitest';
import { escapesTerminal, formatKey, KeybindingResolver, strokeOf } from './keybindings';

const event = (code: string, mods: Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey', boolean>> = {}) => ({ code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods });

describe('strokeOf', () => {
  it('uses the physical key', () => {
    expect(strokeOf(event('KeyP', { ctrlKey: true, shiftKey: true }))).toBe('ctrl+shift+p');
  });
  it('names punctuation and function keys', () => {
    expect(strokeOf(event('Backquote', { ctrlKey: true }))).toBe('ctrl+`');
    expect(strokeOf(event('F5'))).toBe('f5');
    expect(strokeOf(event('Digit1', { altKey: true }))).toBe('alt+1');
  });
  it('ignores lone modifiers', () => {
    expect(strokeOf(event('ControlLeft', { ctrlKey: true }))).toBeNull();
  });
});

describe('formatKey', () => {
  it('formats chords', () => {
    expect(formatKey('ctrl+k z')).toBe('Ctrl+K Z');
    expect(formatKey('escape escape')).toBe('Esc Esc');
  });
});

describe('KeybindingResolver', () => {
  it('runs a matching command', () => {
    const resolver = new KeybindingResolver([{ key: 'ctrl+b', command: 'toggle' }]);
    expect(resolver.press('ctrl+b', {})).toEqual({ kind: 'run', command: 'toggle' });
  });

  it('respects when clauses', () => {
    const resolver = new KeybindingResolver([{ key: 'ctrl+w', command: 'close', when: 'editorFocus' }]);
    expect(resolver.press('ctrl+w', {})).toEqual({ kind: 'none' });
    expect(resolver.press('ctrl+w', { editorFocus: true })).toEqual({ kind: 'run', command: 'close' });
  });

  it('prefers the later binding', () => {
    const resolver = new KeybindingResolver([
      { key: 'ctrl+b', command: 'first' },
      { key: 'ctrl+b', command: 'second' },
    ]);
    expect(resolver.press('ctrl+b', {})).toEqual({ kind: 'run', command: 'second' });
  });

  it('completes chords', () => {
    const resolver = new KeybindingResolver([{ key: 'ctrl+k z', command: 'zen' }]);
    expect(resolver.press('ctrl+k', {})).toEqual({ kind: 'chord' });
    expect(resolver.press('z', {})).toEqual({ kind: 'run', command: 'zen' });
  });

  it('swallows the key that breaks a chord, then resets', () => {
    const resolver = new KeybindingResolver([
      { key: 'ctrl+k z', command: 'zen' },
      { key: 'x', command: 'other' },
    ]);
    resolver.press('ctrl+k', {});
    expect(resolver.press('x', {})).toEqual({ kind: 'chord' });
    expect(resolver.press('x', {})).toEqual({ kind: 'run', command: 'other' });
  });
});

describe('terminal focus', () => {
  const bindings = [
    { key: 'ctrl+n', command: 'new' },
    { key: 'ctrl+shift+p', command: 'palette' },
    { key: 'ctrl+f', command: 'find', when: 'terminalFocus' },
    { key: 'ctrl+k z', command: 'zen' },
  ];

  it('lets only explicit shortcuts out of the terminal', () => {
    const resolver = new KeybindingResolver(bindings);
    expect(resolver.press('ctrl+n', { terminalFocus: true })).toEqual({ kind: 'none' });
    expect(resolver.press('ctrl+k', { terminalFocus: true })).toEqual({ kind: 'none' });
    expect(resolver.press('ctrl+shift+p', { terminalFocus: true })).toEqual({ kind: 'run', command: 'palette' });
    expect(resolver.press('ctrl+f', { terminalFocus: true })).toEqual({ kind: 'run', command: 'find' });
  });

  it('keeps every binding outside the terminal', () => {
    expect(new KeybindingResolver(bindings).press('ctrl+n', { terminalFocus: false })).toEqual({ kind: 'run', command: 'new' });
  });

  it('classifies bindings', () => {
    expect(escapesTerminal({ key: 'ctrl+j', command: 'x' })).toBe(true);
    expect(escapesTerminal({ key: 'ctrl+w', command: 'x' })).toBe(false);
  });
});
