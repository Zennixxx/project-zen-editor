import { PanelBottom, PanelLeft, PanelRight, type LucideIcon } from 'lucide-react';
import { executeCommand } from '../commands/registry';
import { DebugStatusItem } from '../features/debug/StatusItem';
import { GitStatusItems } from '../features/scm/StatusItems';
import { EditorStatus } from '../features/editor/EditorStatus';
import { LspStatusLeft, LspStatusRight } from '../features/lsp/StatusItems';
import { useLayout } from '../store/layout';

function DockToggle({ Icon, title, open, command }: { Icon: LucideIcon; title: string; open: boolean; command: string }) {
  return (
    <button type="button" title={title} className="wb-status-item flex items-center px-2" data-off={!open || undefined} onClick={() => executeCommand(command)}>
      <Icon size={14} />
    </button>
  );
}

/** The dock toggles and the git items live here. */
export function StatusBar() {
  const sidebarOpen = useLayout((s) => s.sidebarOpen);
  const panelOpen = useLayout((s) => s.panelOpen);
  const agentOpen = useLayout((s) => s.agentOpen);
  return (
    <div className="wb-status h-statusbar flex shrink-0 items-center justify-between text-xs">
      <div className="flex h-full items-center">
        <DockToggle Icon={PanelLeft} title="Toggle sidebar" open={sidebarOpen} command="workbench.toggleSidebar" />
        <DockToggle Icon={PanelBottom} title="Toggle panel" open={panelOpen} command="workbench.togglePanel" />
        <DockToggle Icon={PanelRight} title="Toggle AI agent" open={agentOpen} command="workbench.toggleAgent" />
        <DebugStatusItem />
        <GitStatusItems />
        <LspStatusLeft />
      </div>
      <div className="flex h-full items-center">
        <EditorStatus />
        <LspStatusRight />
      </div>
    </div>
  );
}
