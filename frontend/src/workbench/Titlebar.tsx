import { Menu, PanelBottom, PanelLeft, PanelRight, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { executeCommand } from '../commands/registry';
import { shortcutFor } from '../commands/useKeybindings';
import { toggleMaximiseWindow } from '../services/window';
import { useLayout } from '../store/layout';
import { folderName, useWorkspace } from '../store/workspace';
import { DropdownMenu, type MenuEntry } from '../ui';
import { WindowControls } from './WindowControls';

const item = (label: string, command: string, checked?: boolean): MenuEntry => ({ label, checked, shortcut: shortcutFor(command), onSelect: () => executeCommand(command) });
const sep: MenuEntry = { type: 'separator' };

function menuEntries(layout: { sidebarOpen: boolean; panelOpen: boolean; agentOpen: boolean; sidebarPosition: string; panelPosition: string }): MenuEntry[] {
  return [
    {
      label: 'File',
      submenu: [
        item('New File', 'file.newFile'),
        item('Open Folder…', 'file.openFolder'),
        item('Close Folder', 'file.closeFolder'),
        sep,
        item('Save', 'file.save'),
        item('Save All', 'file.saveAll'),
        sep,
        item('Exit', 'workbench.quit'),
      ],
    },
    {
      label: 'View',
      submenu: [
        item('Command Palette…', 'workbench.showCommands'),
        sep,
        item('Primary Sidebar', 'workbench.toggleSidebar', layout.sidebarOpen),
        item('Panel', 'workbench.togglePanel', layout.panelOpen),
        item('AI Agent', 'workbench.toggleAgent', layout.agentOpen),
        sep,
        layout.sidebarPosition === 'left' ? item('Move Primary Sidebar Right', 'workbench.sidebarRight') : item('Move Primary Sidebar Left', 'workbench.sidebarLeft'),
        layout.panelPosition === 'bottom' ? item('Move Panel to Right', 'workbench.panelRight') : item('Move Panel to Bottom', 'workbench.panelBottom'),
        sep,
        item('Zen Mode', 'workbench.toggleZen'),
        item('Reset Layout', 'workbench.resetLayout'),
      ],
    },
    sep,
    item('Settings', 'workbench.openSettings'),
  ];
}

function ToggleButton({ children, active, label, command }: { children: ReactNode; active: boolean; label: string; command: string }) {
  return (
    <button type="button" title={label} className="wb-iconbtn" data-active={active || undefined} onClick={() => executeCommand(command)}>
      {children}
    </button>
  );
}

export function Titlebar() {
  const layout = useLayout();
  const folder = useWorkspace((state) => state.folder);
  return (
    <div className="wb-titlebar h-titlebar relative z-30 flex shrink-0 items-center" onDoubleClick={(event) => event.target === event.currentTarget && toggleMaximiseWindow()}>
      <div className="flex w-[var(--zen-size-activitybar)] shrink-0 items-center justify-center">
        <DropdownMenu
          entries={menuEntries(layout)}
          trigger={({ toggle }) => (
            <button type="button" title="Menu" className="wb-iconbtn" onClick={toggle}>
              <Menu size={16} />
            </button>
          )}
        />
      </div>

      <div className="flex min-w-0 flex-1 justify-center">
        <button type="button" className="wb-cc flex w-[420px] max-w-full items-center gap-2 px-3 text-xs" onClick={() => executeCommand('workbench.quickOpen')}>
          <Search size={13} />
          <span className="flex-1 truncate text-left">{folder ? folderName(folder) : 'zen-editor'}</span>
          <kbd className="font-mono text-[10px] opacity-70">{shortcutFor('workbench.quickOpen')}</kbd>
        </button>
      </div>

      <div className="flex items-center gap-0.5 pr-2">
        <ToggleButton label="Toggle sidebar" active={layout.sidebarOpen} command="workbench.toggleSidebar">
          <PanelLeft size={16} />
        </ToggleButton>
        <ToggleButton label="Toggle panel" active={layout.panelOpen} command="workbench.togglePanel">
          <PanelBottom size={16} />
        </ToggleButton>
        <ToggleButton label="Toggle AI agent" active={layout.agentOpen} command="workbench.toggleAgent">
          <PanelRight size={16} />
        </ToggleButton>
      </div>

      <WindowControls />
    </div>
  );
}
