import { Bug, Files, GitBranch, Search, Settings, Sparkles, Terminal, type LucideIcon } from 'lucide-react';
import { executeCommand } from '../commands/registry';
import { useLayout } from '../store/layout';
import { getDock } from './dockInstance';

interface Item {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  viewId?: string;
}

const activity = (icon: LucideIcon, label: string, viewId: string): Item => ({ icon, label, viewId, onClick: () => getDock()?.activate(viewId) });

const TOP: Item[] = [activity(Files, 'Explorer', 'explorer'), activity(Search, 'Search', 'search'), activity(GitBranch, 'Source Control', 'scm'), activity(Bug, 'Run and Debug', 'debug')];

const BOTTOM: Item[] = [
  { icon: Terminal, label: 'Terminal', onClick: () => executeCommand('workbench.view.terminal') },
  { icon: Sparkles, label: 'AI Agent', onClick: () => executeCommand('workbench.toggleAgent') },
  { icon: Settings, label: 'Settings', onClick: () => executeCommand('workbench.openSettings') },
];

function Group({ items, active }: { items: Item[]; active: string | null }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      {items.map(({ icon: Icon, label, onClick, viewId }) => (
        <button key={label} type="button" title={label} className="wb-activity-item relative" data-active={(viewId !== undefined && viewId === active) || undefined} onClick={onClick}>
          <Icon size={20} strokeWidth={1.6} />
        </button>
      ))}
    </div>
  );
}

/** Tool-window strip: grouped items on the canvas, no border. */
export function ActivityBar() {
  const sidebarOpen = useLayout((s) => s.sidebarOpen);
  const activeSideView = useLayout((s) => s.activeSideView);
  const active = sidebarOpen ? activeSideView : null;
  return (
    <nav className="wb-activity flex shrink-0 flex-col items-center justify-between py-1">
      <Group items={TOP} active={active} />
      <Group items={BOTTOM} active={active} />
    </nav>
  );
}
