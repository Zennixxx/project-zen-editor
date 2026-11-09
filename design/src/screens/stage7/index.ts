import type { ScreenDef } from '../../app/screen';
import { DebugConsoleScreen } from './DebugConsoleScreen';
import { DebugPanesScreen } from './DebugPanesScreen';
import { DebugSession } from './DebugSession';
import { RunDebugView } from './RunDebugView';

const group = 'Stage 7 — Debugging';

export const STAGE7: ScreenDef[] = [
  { id: 's7-1', group, title: 'S7.1 Run and Debug view', component: RunDebugView, states: { config: 'Configuration', empty: 'Empty state' } },
  { id: 's7-2', group, title: 'S7.2 Debug session', component: DebugSession },
  { id: 's7-3', group, title: 'S7.3 Debug panes', component: DebugPanesScreen },
  { id: 's7-4', group, title: 'S7.4 Debug console', component: DebugConsoleScreen },
];
