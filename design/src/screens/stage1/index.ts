import type { ScreenDef } from '../../app/screen';
import { CommandPalette } from './CommandPalette';
import { Docking } from './Docking';
import { FloatingGroup } from './FloatingGroup';
import { MenusAndNotifications } from './MenusAndNotifications';
import { PopoutWindow } from './PopoutWindow';
import { ShellEmpty } from './ShellEmpty';
import { TitlebarScreen } from './TitlebarScreen';
import { ZenMode } from './ZenMode';

const group = 'Stage 1 — Workbench and Layout';

export const STAGE1: ScreenDef[] = [
  { id: 's1-1', group, title: 'S1.1 Workbench shell (no folder)', component: ShellEmpty, states: { default: 'Default', 'sidebar-right': 'Sidebar right', 'panel-right': 'Panel right', 'agent-closed': 'AI panel closed' } },
  { id: 's1-2', group, title: 'S1.2 Titlebar', component: TitlebarScreen, states: { menu: 'Menu open', 'cc-hover': 'Command Center hover', 'cc-focus': 'Command Center focus', 'maximize-hover': 'Maximize hover', 'close-hover': 'Close hover' } },
  { id: 's1-3', group, title: 'S1.3 Command Palette', component: CommandPalette, states: { commands: 'Commands', recent: 'Recently used', empty: 'No results' } },
  { id: 's1-4', group, title: 'S1.4 Docking', component: Docking, states: { center: 'Center', right: 'Edge right', bottom: 'Edge bottom', sidebar: 'Sidebar zone', panel: 'Panel zone', tab: 'Tab strip' } },
  { id: 's1-5', group, title: 'S1.5 Floating group', component: FloatingGroup },
  { id: 's1-6', group, title: 'S1.6 Popout window', component: PopoutWindow, states: { terminal: 'Terminal', chat: 'Chat' } },
  { id: 's1-7', group, title: 'S1.7 Zen mode', component: ZenMode },
  { id: 's1-8', group, title: 'S1.8 Menus, tooltips, notifications', component: MenusAndNotifications, states: { context: 'Context menu', tooltips: 'Tooltips', toasts: 'Toast stack', center: 'Notification center' } },
];
