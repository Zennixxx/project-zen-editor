import { Menu, Minus, PanelBottom, PanelLeft, PanelRight, Search, Square, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { useDesign, type LayoutOptions } from '../app/store';
import { PROJECT_NAME } from '../mock/files';
import { DropdownMenu, type MenuEntry } from '../ui';

const item = (label: string, shortcut?: string): MenuEntry => ({ label, shortcut });
const sep: MenuEntry = { type: 'separator' };

const FILE_MENU: MenuEntry[] = [
  item('New File', 'Ctrl+N'),
  item('Open File…', 'Ctrl+O'),
  item('Open Folder…', 'Ctrl+K Ctrl+O'),
  { label: 'Open Recent', submenu: [item('orders-service'), item('billing-api'), item('zen-editor')] },
  sep,
  item('Save', 'Ctrl+S'),
  item('Save All', 'Ctrl+K S'),
  sep,
  item('Exit'),
];

function menuEntries(viewOpen: boolean): MenuEntry[] {
  return [
    { label: 'File', submenu: FILE_MENU },
    { label: 'Edit', submenu: [item('Undo', 'Ctrl+Z'), item('Redo', 'Ctrl+Y'), sep, item('Find', 'Ctrl+F'), item('Replace', 'Ctrl+H')] },
    { label: 'Selection', submenu: [item('Select All', 'Ctrl+A'), item('Expand Selection', 'Shift+Alt+→')] },
    {
      label: 'View',
      submenuOpen: viewOpen,
      highlighted: viewOpen,
      submenu: [
        item('Command Palette…', 'Ctrl+Shift+P'),
        sep,
        { label: 'Primary Sidebar', checked: true, shortcut: 'Ctrl+B' },
        { label: 'Panel', checked: true, shortcut: 'Ctrl+J' },
        { label: 'AI Agent', checked: true, shortcut: 'Ctrl+Alt+B' },
        sep,
        item('Zen Mode', 'Ctrl+K Z'),
        item('Reset Layout'),
      ],
    },
    { label: 'Go', submenu: [item('Go to File…', 'Ctrl+P'), item('Go to Line…', 'Ctrl+G')] },
    { label: 'Run', submenu: [item('Start Debugging', 'F5'), item('Run Without Debugging', 'Ctrl+F5')] },
    { label: 'Terminal', submenu: [item('New Terminal', 'Ctrl+Shift+`'), item('Split Terminal')] },
    sep,
    { label: 'Settings', shortcut: 'Ctrl+,' },
    { label: 'Help', submenu: [item('Keyboard Shortcuts'), item('About')] },
  ];
}

function ToggleButton({ children, active, label, onClick }: { children: ReactNode; active?: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" title={label} className="wb-iconbtn" data-active={active || undefined} onClick={onClick}>
      {children}
    </button>
  );
}

export interface TitlebarProps {
  menuOpen?: boolean;
  commandCenter?: 'hover' | 'focus';
  windowHover?: 'minimize' | 'maximize' | 'close';
  project?: string;
}

export function Titlebar({ layout, menuOpen, commandCenter, windowHover, project = PROJECT_NAME }: TitlebarProps & { layout: LayoutOptions }) {
  const toggle = (patch: Partial<LayoutOptions>) => {
    const store = useDesign.getState();
    store.set({ layout: { ...store.layout, ...patch } });
  };
  const force = (name: NonNullable<TitlebarProps['windowHover']>) => (windowHover === name ? 'hover' : undefined);

  return (
    <div className="wb-titlebar h-titlebar relative z-30 flex shrink-0 items-center">
      <div className="flex w-[var(--zen-size-activitybar)] shrink-0 items-center justify-center">
        <DropdownMenu
          defaultOpen={menuOpen}
          entries={menuEntries(!!menuOpen)}
          trigger={({ toggle: open }) => (
            <button type="button" title="Menu" className="wb-iconbtn" onClick={open}>
              <Menu size={16} />
            </button>
          )}
        />
      </div>

      <div className="flex min-w-0 flex-1 justify-center">
        <button type="button" data-force={commandCenter} className="wb-cc flex w-[420px] max-w-full items-center gap-2 px-3 text-xs">
          <Search size={13} />
          <span className="flex-1 truncate text-left">{project}</span>
          <kbd className="font-mono text-[10px] opacity-70">Ctrl+Shift+P</kbd>
        </button>
      </div>

      <div className="flex items-center gap-0.5 pr-2">
        <ToggleButton label="Toggle sidebar" active={layout.sidebarOpen} onClick={() => toggle({ sidebarOpen: !layout.sidebarOpen })}>
          <PanelLeft size={16} />
        </ToggleButton>
        <ToggleButton label="Toggle panel" active={layout.panelOpen} onClick={() => toggle({ panelOpen: !layout.panelOpen })}>
          <PanelBottom size={16} />
        </ToggleButton>
        <ToggleButton label="Toggle AI agent" active={layout.agent} onClick={() => toggle({ agent: !layout.agent })}>
          <PanelRight size={16} />
        </ToggleButton>
      </div>

      <div className="flex h-full">
        <button type="button" title="Minimize" data-force={force('minimize')} className="wb-winctl">
          <Minus size={14} />
        </button>
        <button type="button" title="Maximize" data-force={force('maximize')} className="wb-winctl">
          <Square size={11} />
        </button>
        <button type="button" title="Close" data-force={force('close')} className="wb-winctl wb-winctl-close">
          <X size={15} />
        </button>
      </div>
    </div>
  );
}
