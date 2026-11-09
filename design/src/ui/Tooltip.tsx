import type { ReactNode } from 'react';
import { cn } from './cn';
import { Kbd } from './Badge';

interface TooltipProps {
  content: ReactNode;
  shortcut?: string;
  side?: 'top' | 'bottom';
  /** Keeps the tooltip visible (component sheet). */
  open?: boolean;
  children: ReactNode;
  className?: string;
}

export function Tooltip({ content, shortcut, side = 'bottom', open, children, className }: TooltipProps) {
  return (
    <span className={cn('group/tip relative inline-flex', className)}>
      {children}
      <span
        role="tooltip"
        data-open={open || undefined}
        className={cn(
          'pointer-events-none absolute left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border border-editorWidget-border bg-editorWidget-background px-2 py-1 text-xs whitespace-nowrap text-foreground opacity-0 shadow-menu transition-opacity',
          'group-focus-within/tip:opacity-100 group-hover/tip:opacity-100 group-hover/tip:delay-500 data-open:opacity-100',
          side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
        )}
      >
        {content}
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </span>
    </span>
  );
}
