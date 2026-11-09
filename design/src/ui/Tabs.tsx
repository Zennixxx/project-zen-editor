import { useState, type ReactNode } from 'react';
import { cn } from './cn';

interface TabsProps<T extends string> {
  tabs: { id: T; label: ReactNode; count?: number }[];
  value: T;
  onChange?: (id: T) => void;
  className?: string;
}

/** Underlined tabs for panels and settings (the editor tabs are dockview tabs). */
export function Tabs<T extends string>({ tabs, value, onChange, className }: TabsProps<T>) {
  const [current, setCurrent] = useState(value);
  return (
    <div role="tablist" className={cn('flex h-8 gap-1', className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={t.id === current}
          onClick={() => {
            setCurrent(t.id);
            onChange?.(t.id);
          }}
          className={cn(
            'flex items-center gap-1.5 border-b-2 border-transparent px-3 text-xs font-semibold tracking-wide uppercase transition-colors',
            'text-panelTitle-inactiveForeground hover:text-panelTitle-activeForeground',
            'aria-selected:border-panelTitle-activeBorder aria-selected:text-panelTitle-activeForeground',
          )}
        >
          {t.label}
          {t.count !== undefined && (
            <span className="rounded-full bg-badge-background px-1.5 text-2xs text-badge-foreground normal-case">{t.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}
