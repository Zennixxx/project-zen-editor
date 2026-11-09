import { Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { Input, ListRow } from '../../ui';

interface SettingRowProps {
  title: string;
  description: string;
  modified?: boolean;
  children: ReactNode;
}

export function SettingRow({ title, description, modified, children }: SettingRowProps) {
  return (
    <div className={`border-l-2 py-2.5 pl-3 ${modified ? 'border-focusBorder' : 'border-transparent'}`}>
      <div className="flex items-center gap-2 font-medium">
        {title}
        {modified && <span className="text-textLink-foreground text-2xs font-normal">Modified</span>}
      </div>
      <p className="text-descriptionForeground mb-1.5 text-xs">{description}</p>
      {children}
    </div>
  );
}

const CATEGORIES = ['Commonly Used', 'Text Editor', 'Workbench', 'Appearance', 'Terminal', 'Git', 'Python', 'C#', 'Agent', 'Keyboard'];

interface SettingsShellProps {
  active: string;
  query?: string;
  header?: ReactNode;
  children: ReactNode;
}

/** Settings editor frame: search on top, categories on the left, form on the right. */
export function SettingsShell({ active, query, header, children }: SettingsShellProps) {
  return (
    <div className="bg-editor-background flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 px-5 pt-3 pb-2">
        <Input defaultValue={query} placeholder="Search settings" leading={<Search size={14} />} className="flex-1" />
        {header}
      </div>
      <div className="flex min-h-0 flex-1">
        <nav className="w-44 shrink-0 overflow-auto px-2">
          {CATEGORIES.map((c) => (
            <ListRow key={c} selected={c === active} inactive className="rounded-md">
              {c}
            </ListRow>
          ))}
        </nav>
        <div className="min-w-0 flex-1 overflow-auto pr-5 pl-3">{children}</div>
      </div>
    </div>
  );
}
