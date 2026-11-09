import { useEffect } from 'react';
import { useContextKeys } from './context';
import { DEFAULT_KEYBINDINGS } from './defaultKeybindings';
import { KeybindingResolver, formatKey, strokeOf } from './keybindings';
import { executeCommand } from './registry';

/** Display text of the first shortcut bound to a command. */
export function shortcutFor(command: string): string | undefined {
  const binding = DEFAULT_KEYBINDINGS.find((candidate) => candidate.command === command);
  return binding ? formatKey(binding.key) : undefined;
}

/** Routes key presses to commands. Runs in the capture phase, ahead of Monaco and xterm. */
export function useKeybindings(): void {
  useEffect(() => {
    const resolver = new KeybindingResolver(DEFAULT_KEYBINDINGS);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const stroke = strokeOf(event);
      if (!stroke) return;
      const result = resolver.press(stroke, useContextKeys.getState());
      if (result.kind === 'none') return;
      event.preventDefault();
      event.stopPropagation();
      if (result.kind === 'run') executeCommand(result.command);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
}
