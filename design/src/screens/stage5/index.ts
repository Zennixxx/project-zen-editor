import type { ScreenDef } from '../../app/screen';
import { EditorWidgets } from './EditorWidgets';
import { LanguageStatus } from './LanguageStatus';
import { MissingServer } from './MissingServer';
import { ProblemsScreen } from './ProblemsScreen';
import { RunScreen } from './RunScreen';

const group = 'Stage 5 — LSP and Running Code';

export const STAGE5: ScreenDef[] = [
  { id: 's5-1', group, title: 'S5.1 Problems panel', component: ProblemsScreen },
  { id: 's5-2', group, title: 'S5.2 Editor widgets', component: EditorWidgets, states: { completion: 'Completion', hover: 'Hover', signature: 'Signature help', squiggles: 'Squiggles', actions: 'Code actions' } },
  { id: 's5-3', group, title: 'S5.3 Language status', component: LanguageStatus, states: { interpreter: 'Interpreter picker', progress: '$/progress', project: 'Project picker' } },
  { id: 's5-4', group, title: 'S5.4 Missing server notification', component: MissingServer },
  { id: 's5-5', group, title: 'S5.5 Run', component: RunScreen, states: { terminal: 'Run terminal', output: 'Output panel' } },
];
