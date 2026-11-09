import type { ScreenDef } from '../../app/screen';
import { Appearance } from './Appearance';
import { KeybindingsEditor } from './KeybindingsEditor';
import { MarkdownPreview } from './MarkdownPreview';
import { OutlineScreen } from './OutlineScreen';
import { SettingsUi } from './SettingsUi';

const group = 'Stage 8 — Polish';

export const STAGE8: ScreenDef[] = [
  { id: 's8-1', group, title: 'S8.1 Settings UI', component: SettingsUi, states: { ui: 'Form', json: 'JSON view' } },
  { id: 's8-2', group, title: 'S8.2 Settings: Appearance', component: Appearance },
  { id: 's8-3', group, title: 'S8.3 Keybindings editor', component: KeybindingsEditor, states: { table: 'Table', recording: 'Recording', conflict: 'Conflict' } },
  { id: 's8-4', group, title: 'S8.4 Outline view', component: OutlineScreen },
  { id: 's8-5', group, title: 'S8.5 Markdown preview', component: MarkdownPreview },
];
