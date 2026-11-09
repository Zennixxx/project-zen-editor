import { initialize } from '@codingame/monaco-vscode-api';
import { ExtensionHostKind, registerExtension } from '@codingame/monaco-vscode-api/extensions';
import getConfigurationServiceOverride, { updateUserConfiguration } from '@codingame/monaco-vscode-configuration-service-override';
import getLanguagesServiceOverride from '@codingame/monaco-vscode-languages-service-override';
import getTextmateServiceOverride from '@codingame/monaco-vscode-textmate-service-override';
import getThemeServiceOverride from '@codingame/monaco-vscode-theme-service-override';
import './languages';
import EditorWorker from '@codingame/monaco-vscode-editor-api/esm/vs/editor/editor.worker.js?worker';
import TextMateWorker from '@codingame/monaco-vscode-textmate-service-override/worker?worker';
import tomlGrammarUrl from './grammars/toml.tmLanguage.json?url';
import type { ZenTextMateTheme } from '../../theme/shikiTheme';

const THEME_ID = 'Zen Dark';

window.MonacoEnvironment = {
  getWorker: (_moduleId: string, label: string) => (label === 'TextMateWorker' ? new TextMateWorker() : new EditorWorker()),
};

let ready: Promise<void> | null = null;

function register(theme: ZenTextMateTheme): Promise<void> {
  const { registerFileUrl, whenReady } = registerExtension(
    {
      name: 'zen-editor-builtin',
      publisher: 'zen-editor',
      version: '1.0.0',
      engines: { vscode: '*' },
      contributes: {
        themes: [{ id: THEME_ID, label: THEME_ID, uiTheme: 'vs-dark', path: './zen-dark.json' }],
        // VS Code ships no TOML grammar, so the editor brings its own.
        languages: [{ id: 'toml', extensions: ['.toml'], aliases: ['TOML'] }],
        grammars: [{ language: 'toml', scopeName: 'source.toml', path: './toml.tmLanguage.json' }],
      },
    },
    ExtensionHostKind.LocalProcess,
  );
  registerFileUrl('zen-dark.json', URL.createObjectURL(new Blob([JSON.stringify(theme)], { type: 'application/json' })));
  registerFileUrl('toml.tmLanguage.json', tomlGrammarUrl);
  return whenReady();
}

/** Applies accent and token overrides to a running Monaco, without re-registering the theme. */
export function applyMonacoTheme(theme: ZenTextMateTheme): Promise<void> {
  return updateUserConfiguration(
    JSON.stringify({
      'workbench.colorTheme': THEME_ID,
      'workbench.colorCustomizations': theme.colors,
      'editor.tokenColorCustomizations': { textMateRules: theme.tokenColors },
      // Our own large-file mode decides this; Monaco's would also block "Enable anyway".
      'editor.largeFileOptimizations': false,
    }),
  );
}

/** Boots the VS Code services once. `theme` is the resolved Zen Dark TextMate theme. */
export function setupMonaco(theme: ZenTextMateTheme): Promise<void> {
  ready ??= (async () => {
    await initialize({
      ...getConfigurationServiceOverride(),
      ...getLanguagesServiceOverride(),
      ...getTextmateServiceOverride(),
      ...getThemeServiceOverride(),
    });
    await register(theme);
    await applyMonacoTheme(theme);
  })();
  return ready;
}
