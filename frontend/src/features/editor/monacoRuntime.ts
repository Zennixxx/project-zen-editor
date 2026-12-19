import * as monaco from '@codingame/monaco-vscode-editor-api';
import { useSettings } from '../../store/settings';
import { useThemes } from '../../store/themes';
import { resolveTheme } from '../../theme/resolver';
import { readSettings } from '../../theme/settings';
import type { ZenTextMateTheme } from '../../theme/shikiTheme';
import { applyMonacoTheme, setupMonaco } from './monacoSetup';

export type MonacoApi = typeof monaco;

function currentTheme(): ZenTextMateTheme {
  const settings = readSettings(useSettings.getState().sources);
  const imported = useThemes.getState().getActiveParsedTheme(settings.themeName);
  const resolved = resolveTheme({ ...settings, imported });
  // Monaco ignores keys it does not know, so every VS Code named token can go through.
  const colors = Object.fromEntries(Object.entries(resolved.tokens).filter(([key]) => !key.startsWith('zen.')));
  return { ...resolved.textMate, colors: { ...colors, ...resolved.textMate.colors } };
}

let started: Promise<MonacoApi> | null = null;

/** Monaco, booted and themed. Kept behind a dynamic import so the shell paints without it. */
export function startMonaco(): Promise<MonacoApi> {
  started ??= setupMonaco(currentTheme()).then(() => {
    let appliedSources = useSettings.getState().sources;
    let appliedImported = useThemes.getState().imported;
    useSettings.subscribe(({ sources }) => {
      if (sources === appliedSources) return;
      appliedSources = sources;
      void applyMonacoTheme(currentTheme());
    });
    useThemes.subscribe(({ imported }) => {
      if (imported === appliedImported) return;
      appliedImported = imported;
      void applyMonacoTheme(currentTheme());
    });
    void applyMonacoTheme(currentTheme());
    return monaco;
  });
  return started;
}
