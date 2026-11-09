import { Loader2 } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-lg border border-editorWidget-border bg-editorWidget-background p-3', className)} {...rest} />;
}

/** Determinate when `value` (0–100) is set, otherwise an indeterminate sliding bar. */
export function ProgressBar({ value, className }: { value?: number; className?: string }) {
  return (
    <div
      role="progressbar"
      aria-valuenow={value}
      className={cn('relative h-1 overflow-hidden rounded-full bg-list-inactiveSelectionBackground', className)}
    >
      {value === undefined ? (
        <div className="absolute inset-y-0 w-1/3 animate-[zen-slide_1.2s_var(--zen-ease)_infinite] rounded-full bg-progressBar-background" />
      ) : (
        <div className="h-full rounded-full bg-progressBar-background transition-[width]" style={{ width: `${value}%` }} />
      )}
    </div>
  );
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn('animate-spin text-descriptionForeground', className)} />;
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, actions, className }: EmptyStateProps) {
  return (
    <div className={cn('flex flex-col items-center gap-2 px-6 py-8 text-center', className)}>
      {icon && <span className="text-disabledForeground">{icon}</span>}
      <div className="font-medium">{title}</div>
      {description && <p className="text-descriptionForeground max-w-64 text-xs">{description}</p>}
      {actions && <div className="mt-2 flex flex-wrap justify-center gap-2">{actions}</div>}
    </div>
  );
}

/** Visual sash between two areas; the drag behavior itself comes from dockview. */
export function Splitter({ orientation = 'vertical', active, className }: { orientation?: 'vertical' | 'horizontal'; active?: boolean; className?: string }) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      data-force={active ? 'hover' : undefined}
      className={cn(
        'shrink-0 rounded-sm bg-transparent transition-colors hover:bg-sash-hoverBorder',
        orientation === 'vertical' ? 'h-full w-1 cursor-col-resize' : 'h-1 w-full cursor-row-resize',
        className,
      )}
    />
  );
}
