import { DebugConsole, BREAKPOINT, BREAKPOINT_CONDITIONAL, BREAKPOINT_DISABLED, PAUSED_ARROW } from '../../panels/DebugViews';
import { editorView, outputView, problemsView, terminalView } from '../../panels/views';
import { StatusItem, type StatusProps } from '../../shell/StatusBar';
import type { ViewSpec } from '../../shell/Workbench';
import { Bug } from 'lucide-react';

export const PAUSED_EDITOR: ViewSpec[][] = [
  [
    editorView('service.py', {
      indentGuides: 4,
      activeLine: 36,
      revealLine: 24,
      glyphs: { 29: BREAKPOINT, 36: PAUSED_ARROW, 40: BREAKPOINT_CONDITIONAL, 43: BREAKPOINT_DISABLED },
      lineClass: { 36: 'bg-debug-pausedLineBackground' },
      after: {
        33: <span className="text-descriptionForeground ml-4 italic">attempt = 1</span>,
        36: <span className="text-descriptionForeground ml-4 italic">order = Order(id=1, customer="Anna")</span>,
      },
    }),
  ],
];

export const DEBUG_PANEL: ViewSpec[] = [
  { id: 'console', title: 'Debug Console', node: <DebugConsole />, actions: 'terminal', active: true },
  terminalView(),
  problemsView(),
  outputView(),
];

export const DEBUG_STATUS: StatusProps = {
  left: (
    <StatusItem title="Debug session">
      <Bug size={13} className="text-debug-pausedForeground" /> Python: Current File
    </StatusItem>
  ),
};
