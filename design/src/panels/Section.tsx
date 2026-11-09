import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '../ui';

interface SideViewProps {
  /** Omitted when the tab already names the view. */
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/** Sidebar island content with a title row; `wb-side` gives the group its sidebar background. */
export function SideView({ title, actions, children }: SideViewProps) {
  return (
    <div className="wb-side text-sideBar-foreground flex h-full flex-col overflow-hidden">
      {(title || actions) && (
        <div className="text-sideBarSectionHeader-foreground h-row flex shrink-0 items-center justify-between px-3 text-[11px] font-semibold tracking-wide uppercase">
          <span className="truncate">{title}</span>
          {actions && <span className="text-descriptionForeground flex items-center gap-2">{actions}</span>}
        </div>
      )}
      {children}
    </div>
  );
}

interface SectionProps {
  title: string;
  count?: number;
  collapsed?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}

export function Section({ title, count, collapsed, actions, children }: SectionProps) {
  return (
    <section>
      <div className="text-sideBarSectionHeader-foreground h-row flex items-center gap-1 pr-2 pl-1 text-[11px] font-semibold tracking-wide uppercase">
        <ChevronRight size={14} className={collapsed ? '' : 'rotate-90'} />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {actions && <span className="text-descriptionForeground flex items-center gap-1.5">{actions}</span>}
        {count !== undefined && <Badge tone="neutral">{count}</Badge>}
      </div>
      {!collapsed && children}
    </section>
  );
}
