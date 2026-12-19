import type { editor as MonacoEditor } from '@codingame/monaco-vscode-editor-api';
import { openContextMenu } from '../../store/overlays';
import type { MonacoApi } from '../editor/loadMonaco';
import { breakpointGlyphKind, sameDebugPath } from './model';
import { addConditionalBreakpoint, editBreakpointCondition, removeBreakpoint, setBreakpointEnabled, toggleBreakpoint, useDebug } from './store';
import './debugGutter.css';

const GLYPH_CLASS = {
  paused: 'zen-dbg-paused-arrow',
  breakpoint: 'zen-dbg-bp',
  conditional: 'zen-dbg-bp-conditional',
  disabled: 'zen-dbg-bp-disabled',
  unverified: 'zen-dbg-bp-unverified',
} as const;

/** Renders breakpoints and the paused execution line in Monaco's glyph margin. */
export function attachDebugGutter(monaco: MonacoApi, editor: MonacoEditor.IStandaloneCodeEditor, path: string): () => void {
  const collection = editor.createDecorationsCollection();

  const repaint = () => {
    const model = editor.getModel();
    if (!model || model.isDisposed()) return;
    const { snapshot } = useDebug.getState();
    const activeSession = snapshot.state !== 'idle';
    const activeFrame = snapshot.state === 'paused' ? snapshot.frames.find((f) => f.id === snapshot.activeFrameId) ?? snapshot.frames[0] : undefined;
    const pausedLine = activeFrame && activeFrame.path && sameDebugPath(activeFrame.path, path) ? activeFrame.line : 0;

    const decorations: MonacoEditor.IModelDeltaDecoration[] = [];
    const fileBps = snapshot.breakpoints.filter((bp) => sameDebugPath(bp.path, path));

    for (const bp of fileBps) {
      const actual = bp.actualLine ?? 0;
      const line = Math.min(Math.max(1, actual > 0 && activeSession ? actual : bp.line), model.getLineCount());
      const pausedHere = line === pausedLine;
      const kind = breakpointGlyphKind(bp, pausedHere, activeSession);
      const hoverParts: string[] = [];
      if (bp.condition) hoverParts.push(`Condition: ${bp.condition}`);
      if (!bp.enabled) hoverParts.push('Disabled');
      else if (activeSession && !bp.verified) hoverParts.push(bp.message || 'Unverified breakpoint');
      if (hoverParts.length === 0) hoverParts.push('Breakpoint');

      decorations.push({
        range: new monaco.Range(line, 1, line, 1),
        options: {
          glyphMarginClassName: GLYPH_CLASS[kind],
          glyphMarginHoverMessage: { value: hoverParts.join(' · ') },
          stickiness: monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      });
    }

    if (pausedLine > 0 && pausedLine <= model.getLineCount()) {
      const hasBpHere = fileBps.some((bp) => ((bp.actualLine ?? 0) > 0 && activeSession ? (bp.actualLine ?? 0) : bp.line) === pausedLine);
      decorations.push({
        range: new monaco.Range(pausedLine, 1, pausedLine, 1),
        options: {
          isWholeLine: true,
          className: 'zen-dbg-paused-line',
          glyphMarginClassName: hasBpHere ? undefined : GLYPH_CLASS.paused,
        },
      });
    }

    collection.set(decorations);
  };

  const sub = useDebug.subscribe(repaint);
  const mouseSub = editor.onMouseDown((e) => {
    if (e.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN) return;
    const line = e.target.position?.lineNumber;
    if (!line) return;

    if (e.event.leftButton) {
      void toggleBreakpoint(path, line);
      return;
    }

    if (e.event.rightButton) {
      e.event.preventDefault();
      e.event.stopPropagation();
      const existing = useDebug.getState().snapshot.breakpoints.find((bp) => sameDebugPath(bp.path, path) && bp.line === line);
      const entries = existing
        ? [
            { label: 'Edit Condition…', onSelect: () => void editBreakpointCondition(existing) },
            { label: existing.enabled ? 'Disable Breakpoint' : 'Enable Breakpoint', onSelect: () => void setBreakpointEnabled(existing.id, !existing.enabled) },
            { label: 'Remove Breakpoint', onSelect: () => void removeBreakpoint(existing.id) },
          ]
        : [
            { label: 'Add Breakpoint', onSelect: () => void toggleBreakpoint(path, line) },
            { label: 'Add Conditional Breakpoint…', onSelect: () => void addConditionalBreakpoint(path, line) },
          ];
      openContextMenu(e.event.posx, e.event.posy, entries);
    }
  });

  repaint();

  return () => {
    sub();
    mouseSub.dispose();
    collection.clear();
  };
}
