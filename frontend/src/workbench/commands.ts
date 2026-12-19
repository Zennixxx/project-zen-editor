import { registerCommand, type Command } from '../commands/registry';
import { useActiveEditor } from '../features/editor/activeEditor';
import { openFile, openMarkdownPreview } from '../features/editor/editors';
import { isMarkdownPath } from '../features/markdown/MarkdownPreviewPanel';
import { openUserSettings, settingsPaths } from '../services/settings';
import { quitApp } from '../services/window';
import { useLayout } from '../store/layout';
import { getDock } from './dockInstance';
import { VIEWS } from './views';
import type { Dock } from './Dock';

const withDock = (action: (dock: Dock) => void | Promise<void>) => () => {
  const dock = getDock();
  return dock ? action(dock) : undefined;
};

const viewCommand = (id: string, viewId: string): Command => ({
  id,
  category: 'View',
  title: `Show ${VIEWS[viewId]?.title ?? viewId}`,
  run: withDock((dock) => dock.reveal(viewId)),
});

const COMMANDS: Command[] = [
  { id: 'workbench.showCommands', category: 'View', title: 'Command Palette', run: () => useLayout.setState((s) => ({ paletteOpen: !s.paletteOpen })) },
  { id: 'workbench.toggleSidebar', category: 'View', title: 'Toggle Primary Sidebar', run: withDock((dock) => dock.toggleZone('sidebar')) },
  { id: 'workbench.togglePanel', category: 'View', title: 'Toggle Panel', run: withDock((dock) => dock.toggleZone('panel')) },
  { id: 'workbench.toggleAgent', category: 'View', title: 'Toggle AI Agent', run: withDock((dock) => dock.toggleZone('agent')) },
  { id: 'workbench.toggleZen', category: 'View', title: 'Toggle Zen Mode', run: withDock((dock) => dock.setZen(!useLayout.getState().zen)) },
  { id: 'workbench.exitZen', category: 'View', title: 'Exit Zen Mode', when: 'zenMode', run: withDock((dock) => dock.setZen(false)) },
  { id: 'workbench.resetLayout', category: 'View', title: 'Reset Layout', run: withDock((dock) => dock.reset()) },
  { id: 'workbench.sidebarLeft', category: 'View', title: 'Move Primary Sidebar Left', run: withDock((dock) => dock.setSidebarPosition('left')) },
  { id: 'workbench.sidebarRight', category: 'View', title: 'Move Primary Sidebar Right', run: withDock((dock) => dock.setSidebarPosition('right')) },
  { id: 'workbench.panelBottom', category: 'View', title: 'Move Panel to Bottom', run: withDock((dock) => dock.setPanelPosition('bottom')) },
  { id: 'workbench.panelRight', category: 'View', title: 'Move Panel to Right', run: withDock((dock) => dock.setPanelPosition('right')) },
  { id: 'workbench.closeActiveView', category: 'View', title: 'Close Active View', run: withDock((dock) => dock.closeActive()) },
  { id: 'workbench.floatActiveView', category: 'View', title: 'Float Active View', run: withDock((dock) => dock.floatActive()) },
  { id: 'workbench.detachActiveView', category: 'View', title: 'Move Active View into New Window', run: withDock((dock) => dock.detachActive()) },
  viewCommand('workbench.view.explorer', 'explorer'),
  viewCommand('workbench.view.search', 'search'),
  viewCommand('workbench.view.scm', 'scm'),
  viewCommand('workbench.view.debug', 'debug'),
  viewCommand('workbench.view.debugConsole', 'debugConsole'),
  viewCommand('workbench.view.terminal', 'terminal'),
  viewCommand('workbench.view.problems', 'problems'),
  viewCommand('workbench.view.output', 'output'),
  { id: 'workbench.openSettings', category: 'Preferences', title: 'Open Settings (UI)', run: withDock((dock) => dock.reveal('settings')) },
  {
    id: 'workbench.openSettingsJson',
    category: 'Preferences',
    title: 'Open User Settings (JSON)',
    run: async () => {
      const paths = await settingsPaths();
      if (paths.user) {
        await openFile(paths.user);
        return;
      }
      await openUserSettings();
    },
  },
  { id: 'workbench.openKeybindings', category: 'Preferences', title: 'Open Keyboard Shortcuts', run: withDock((dock) => dock.reveal('keybindings')) },
  {
    id: 'markdown.showPreviewToSide',
    category: 'Markdown',
    title: 'Open Preview to the Side',
    run: () => {
      const path = useActiveEditor.getState().path;
      if (path && isMarkdownPath(path)) openMarkdownPreview(path, true);
    },
  },
  {
    id: 'markdown.showPreview',
    category: 'Markdown',
    title: 'Open Preview',
    run: () => {
      const path = useActiveEditor.getState().path;
      if (path && isMarkdownPath(path)) openMarkdownPreview(path, false);
    },
  },
  { id: 'workbench.quit', category: 'File', title: 'Exit', run: quitApp },
];

/** Registers the workbench commands once and returns the cleanup function. */
export function registerWorkbenchCommands(): () => void {
  const disposers = COMMANDS.map(registerCommand);
  return () => disposers.forEach((dispose) => dispose());
}
