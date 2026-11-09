import type { ScreenDef } from '../../app/screen';
import { ShellPicker } from './ShellPicker';
import { TerminalFind } from './TerminalFind';
import { TerminalScreen } from './TerminalScreen';

const group = 'Stage 3 — Terminal';

export const STAGE3: ScreenDef[] = [
  { id: 's3-1', group, title: 'S3.1 Terminal panel', component: TerminalScreen, states: { output: 'Colored output', tabs: 'Several terminals', split: 'Split' } },
  { id: 's3-2', group, title: 'S3.2 Shell picker', component: ShellPicker },
  { id: 's3-3', group, title: 'S3.3 Terminal find widget', component: TerminalFind },
];
