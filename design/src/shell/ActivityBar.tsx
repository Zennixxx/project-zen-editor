import { Bug, Files, GitBranch, Search, Settings, Sparkles, Terminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Badge } from '../ui';

interface Item {
  icon: LucideIcon;
  label: string;
}

const TOP: Item[] = [
  { icon: Files, label: 'Explorer' },
  { icon: Search, label: 'Search' },
  { icon: GitBranch, label: 'Source Control' },
  { icon: Bug, label: 'Run and Debug' },
];

const BOTTOM: Item[] = [
  { icon: Terminal, label: 'Terminal' },
  { icon: Sparkles, label: 'AI Agent' },
  { icon: Settings, label: 'Settings' },
];

interface Props {
  active: string;
  badges?: Record<string, number>;
}

function Group({ items, active, badges }: Props & { items: Item[] }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      {items.map(({ icon: Icon, label }) => (
        <button key={label} type="button" title={label} className="wb-activity-item relative" data-active={label === active || undefined}>
          <Icon size={20} strokeWidth={1.6} />
          {badges?.[label] !== undefined && <Badge className="absolute -top-0.5 -right-0.5 h-3.5 min-w-3.5 px-1 text-[9px]">{badges[label]}</Badge>}
        </button>
      ))}
    </div>
  );
}

/** Tool-window strip: grouped items on the canvas, no border. */
export function ActivityBar({ active, badges }: Props) {
  return (
    <nav className="wb-activity flex shrink-0 flex-col items-center justify-between py-1">
      <Group items={TOP} active={active} badges={badges} />
      <Group items={BOTTOM} active={active} badges={badges} />
    </nav>
  );
}
