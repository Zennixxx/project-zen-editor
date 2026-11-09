import * as monaco from '@codingame/monaco-vscode-editor-api';
import { useSettings } from '../../store/settings';
import { resolveTheme } from '../../theme/resolver';
import { readSettings } from '../../theme/settings';
import type { ZenTextMateTheme } from '../../theme/shikiTheme';
import { applyMonacoTheme, setupMonaco } from './monacoSetup';

export type MonacoApi = typeof monaco;

function currentTheme(): ZenTextMateTheme {
  const resolved = resolveTheme(readSettings(useSettings.getState().sources));
  // Monaco ignores keys it does not know, so every VS Code named token can go through.
  const colors = Object.fromEntries(Object.entries(resolved.tokens).filter(([key]) => !key.startsWith('zen.')));
  return { ...resolved.textMate, colors: { ...colors, ...resolved.textMate.colors } };
}

let started: Promise<MonacoApi> | null = null;

/** Monaco, booted and themed. Kept behind a dynamic import so the shell paints without it. */
export function startMonaco(): Promise<MonacoApi> {
  started ??= setupMonaco(currentTheme()).then(() => {
    let applied = useSettings.getState().sources;
    useSettings.subscribe(({ sources }) => {
      if (sources === applied) return;
      applied = sources;
      void applyMonacoTheme(currentTheme());
    });
    void applyMonacoTheme(currentTheme());
    return monaco;
  });
  return started;
}
