import type { FC } from 'react';
import { AgentView } from '../features/agent/AgentView';
import { DebugConsoleView } from '../features/debug/DebugConsoleView';
import { DebugView } from '../features/debug/DebugView';
import { Explorer } from '../features/explorer/Explorer';
import { KeybindingsView } from '../features/keybindings/KeybindingsView';
import { ProblemsView } from '../features/lsp/ProblemsView';
import { OutputView } from '../features/output/OutputView';
import { ScmView } from '../features/scm/ScmView';
import { SearchView } from '../features/search/SearchView';
import { SettingsView } from '../features/settings/SettingsView';
import { TerminalView } from '../features/terminal/TerminalView';
import { Welcome } from './Welcome';

export type Zone = 'sidebar' | 'panel' | 'agent' | 'editor';

export interface ViewDef {
  id: string;
  title: string;
  /** Where the view lives by default and returns to. */
  zone: Zone;
  tab: 'editor' | 'panel';
  detachable: boolean;
  Component: FC;
}

const LIST: ViewDef[] = [
  { id: 'welcome', title: 'Welcome', zone: 'editor', tab: 'editor', detachable: false, Component: Welcome },
  { id: 'settings', title: 'Settings', zone: 'editor', tab: 'editor', detachable: false, Component: SettingsView },
  { id: 'keybindings', title: 'Keyboard Shortcuts', zone: 'editor', tab: 'editor', detachable: false, Component: KeybindingsView },
  { id: 'explorer', title: 'Explorer', zone: 'sidebar', tab: 'panel', detachable: true, Component: Explorer },
  { id: 'search', title: 'Search', zone: 'sidebar', tab: 'panel', detachable: true, Component: SearchView },
  { id: 'scm', title: 'Source Control', zone: 'sidebar', tab: 'panel', detachable: true, Component: ScmView },
  { id: 'debug', title: 'Run and Debug', zone: 'sidebar', tab: 'panel', detachable: true, Component: DebugView },
  { id: 'terminal', title: 'Terminal', zone: 'panel', tab: 'panel', detachable: true, Component: TerminalView },
  { id: 'debugConsole', title: 'Debug Console', zone: 'panel', tab: 'panel', detachable: true, Component: DebugConsoleView },
  { id: 'problems', title: 'Problems', zone: 'panel', tab: 'panel', detachable: false, Component: ProblemsView },
  { id: 'output', title: 'Output', zone: 'panel', tab: 'panel', detachable: false, Component: OutputView },
  { id: 'agent', title: 'AI Agent', zone: 'agent', tab: 'panel', detachable: true, Component: AgentView },
];

export const VIEWS: Record<string, ViewDef> = Object.fromEntries(LIST.map((view) => [view.id, view]));

export const viewsInZone = (zone: Zone): ViewDef[] => LIST.filter((view) => view.zone === zone);
