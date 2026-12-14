import type { editor as MonacoEditor } from '@codingame/monaco-vscode-editor-api';
import { EDITOR_METRICS } from '../../theme/editorMetrics';
import { CODE_FONT_STACK } from '../../theme/fonts';

/** Options shared by every diff editor of the app. */
export function diffEditorOptions(codeSize: number): MonacoEditor.IStandaloneDiffEditorConstructionOptions {
  return {
    automaticLayout: true,
    fontFamily: CODE_FONT_STACK,
    fontSize: codeSize,
    lineHeight: EDITOR_METRICS.lineHeight,
    originalEditable: false,
    fixedOverflowWidgets: true,
    scrollBeyondLastLine: false,
    glyphMargin: false,
    lineDecorationsWidth: EDITOR_METRICS.diffSignWidth,
  };
}
