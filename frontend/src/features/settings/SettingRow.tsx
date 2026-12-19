import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { IconButton } from '../../ui';

interface SettingRowProps {
  title: string;
  description: string;
  modified?: boolean;
  onReset?: () => void;
  children: ReactNode;
}

export function SettingRow({ title, description, modified, onReset, children }: SettingRowProps) {
  return (
    <div className={`border-l-2 py-2.5 pl-3 ${modified ? 'border-focusBorder' : 'border-transparent'}`}>
      <div className="flex items-center justify-between gap-2 font-medium">
        <div className="flex items-center gap-2">
          <span>{title}</span>
          {modified && <span className="text-textLink-foreground text-2xs font-normal">Modified</span>}
        </div>
        {modified && onReset && (
          <IconButton label="Reset setting" size="sm" onClick={onReset}>
            <RotateCcw size={12} />
          </IconButton>
        )}
      </div>
      <p className="text-descriptionForeground mb-1.5 text-xs">{description}</p>
      {children}
    </div>
  );
}
