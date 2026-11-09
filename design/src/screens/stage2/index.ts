import type { ScreenDef } from '../../app/screen';
import { ConflictDialog } from './ConflictDialog';
import { EditorScreen } from './EditorScreen';
import { ExplorerScreen } from './ExplorerScreen';
import { QuickOpen } from './QuickOpen';
import { SearchScreen } from './SearchScreen';
import { SpecialEditors } from './SpecialEditors';
import { StatusBarScreen } from './StatusBarScreen';
import { Welcome } from './Welcome';

const group = 'Stage 2 — Explorer and Editor';

export const STAGE2: ScreenDef[] = [
  { id: 's2-1', group, title: 'S2.1 Welcome', component: Welcome },
  { id: 's2-2', group, title: 'S2.2 Explorer', component: ExplorerScreen, states: { tree: 'Tree', multi: 'Multi-select', rename: 'Inline rename', ignored: 'Gitignored', drag: 'Drag over folder', loading: 'Loading row' } },
  { id: 's2-3', group, title: 'S2.3 Editor', component: EditorScreen, states: { tabs: 'Tabs', overflow: 'Tab overflow', split: 'Split groups', gutter: 'Gutter and minimap' } },
  { id: 's2-4', group, title: 'S2.4 Status bar', component: StatusBarScreen, states: { overview: 'Overview', encoding: 'Encoding', eol: 'EOL', indent: 'Indentation' } },
  { id: 's2-5', group, title: 'S2.5 Conflict dialog', component: ConflictDialog },
  { id: 's2-6', group, title: 'S2.6 Special editors', component: SpecialEditors, states: { large: 'Large file', binary: 'Binary', image: 'Image preview' } },
  { id: 's2-7', group, title: 'S2.7 Quick Open', component: QuickOpen },
  { id: 's2-8', group, title: 'S2.8 Search view', component: SearchScreen, states: { results: 'Results', replace: 'Replace preview' } },
];
