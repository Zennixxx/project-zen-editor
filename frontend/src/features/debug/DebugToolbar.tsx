import { ArrowDownToDot, ArrowUpFromDot, Pause, Play, Redo, RotateCw, Square } from 'lucide-react';
import { continueDebugging, pauseDebugging, restartDebugging, stepInto, stepOut, stepOver, stopDebugging, useDebug } from './store';
import { IconButton } from '../../ui';

/** Floating toolbar shown over the workbench while a debug session is active. */
export function DebugToolbar() {
  const state = useDebug((s) => s.snapshot.state);
  if (state === 'idle') return null;

  const paused = state === 'paused';
  const running = state === 'running' || state === 'starting';

  return (
    <div
      role="toolbar"
      aria-label="Debug Controls"
      className="bg-editorWidget-background border-editorWidget-border shadow-float absolute top-11 left-1/2 z-40 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border p-0.5"
    >
      <IconButton label="Continue (F5)" size="sm" className="text-debug-continueForeground" disabled={!paused} onClick={() => void continueDebugging()}>
        <Play size={14} />
      </IconButton>
      <IconButton label="Pause (F6)" size="sm" disabled={!running} onClick={() => void pauseDebugging()}>
        <Pause size={14} />
      </IconButton>
      <IconButton label="Step Over (F10)" size="sm" disabled={!paused} onClick={() => void stepOver()}>
        <Redo size={14} />
      </IconButton>
      <IconButton label="Step Into (F11)" size="sm" disabled={!paused} onClick={() => void stepInto()}>
        <ArrowDownToDot size={14} />
      </IconButton>
      <IconButton label="Step Out (Shift+F11)" size="sm" disabled={!paused} onClick={() => void stepOut()}>
        <ArrowUpFromDot size={14} />
      </IconButton>
      <IconButton label="Restart (Ctrl+Shift+F5)" size="sm" className="text-debug-continueForeground" onClick={() => void restartDebugging()}>
        <RotateCw size={14} />
      </IconButton>
      <IconButton label="Stop (Shift+F5)" size="sm" className="text-debug-stopForeground" onClick={() => void stopDebugging()}>
        <Square size={14} />
      </IconButton>
    </div>
  );
}
