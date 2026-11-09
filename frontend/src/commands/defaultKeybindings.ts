import type { Keybinding } from './keybindings';

export const DEFAULT_KEYBINDINGS: Keybinding[] = [
  { key: 'ctrl+shift+p', command: 'workbench.showCommands' },
  { key: 'f1', command: 'workbench.showCommands' },
  { key: 'ctrl+b', command: 'workbench.toggleSidebar' },
  { key: 'ctrl+j', command: 'workbench.togglePanel' },
  { key: 'ctrl+alt+b', command: 'workbench.toggleAgent' },
  { key: 'ctrl+k z', command: 'workbench.toggleZen' },
  { key: 'escape escape', command: 'workbench.exitZen', when: 'zenMode' },
  { key: 'ctrl+shift+e', command: 'workbench.view.explorer' },
  { key: 'ctrl+shift+f', command: 'workbench.view.search' },
  { key: 'ctrl+shift+g', command: 'workbench.view.scm' },
  { key: 'ctrl+shift+d', command: 'workbench.view.debug' },
  { key: 'ctrl+`', command: 'workbench.view.terminal' },
  { key: 'ctrl+`', command: 'workbench.togglePanel', when: 'terminalFocus' },
  { key: 'ctrl+w', command: 'workbench.closeActiveView', when: '!inputFocus' },
];
