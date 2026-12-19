import { useEffect, useMemo } from 'react';
import { useContextKeys } from './context';
import { DEFAULT_KEYBINDINGS } from './defaultKeybindings';
import { KeybindingResolver, formatKey, strokeOf } from './keybindings';
import { executeCommand } from './registry';
import { mergeKeybindings, startUserKeybindings, useUserKeybindings } from './userKeybindings';

/** Display text of the first shortcut bound to a command. */
export function shortcutFor(command: string): string | undefined {
  const overrides = useUserKeybindings.getState().overrides;
  const merged = mergeKeybindings(DEFAULT_KEYBINDINGS, overrides);
  const binding = merged.find((candidate) => candidate.command === command);
  return binding ? formatKey(binding.key) : undefined;
}

/** Routes key presses to commands. Runs in the capture phase, ahead of Monaco and xterm. */
export function useKeybindings(): void {
  const overrides = useUserKeybindings((s) => s.overrides);

  useEffect(() => {
    return startUserKeybindings();
  }, []);

  const resolver = useMemo(() => {
    const merged = mergeKeybindings(DEFAULT_KEYBINDINGS, overrides);
    return new KeybindingResolver(merged);
  }, [overrides]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (useUserKeybindings.getState().recording) return;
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
  }, [resolver]);
}
