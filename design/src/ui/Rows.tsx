import { ChevronRight, Loader2 } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

interface ListRowProps extends HTMLAttributes<HTMLDivElement> {
  selected?: boolean;
  /** Selected row in a list that does not have focus. */
  inactive?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  /** Left padding in px, used by tree rows for nesting. */
  indent?: number;
  leading?: ReactNode;
  trailing?: ReactNode;
}

export function ListRow({ selected, inactive, dimmed, disabled, indent = 8, leading, trailing, className, children, style, ...rest }: ListRowProps) {
  return (
    <div
      role="option"
      aria-selected={selected}
      aria-disabled={disabled || undefined}
      data-inactive={inactive || undefined}
      style={{ paddingLeft: indent, ...style }}
      className={cn(
        'flex h-row cursor-default items-center gap-1.5 pr-2 text-sideBar-foreground transition-colors',
        'hover:bg-list-hoverBackground hover:text-list-hoverForeground',
        'aria-selected:bg-list-activeSelectionBackground aria-selected:text-list-activeSelectionForeground',
        'data-inactive:aria-selected:bg-list-inactiveSelectionBackground',
        'aria-disabled:pointer-events-none aria-disabled:opacity-40',
        dimmed && 'text-gitDecoration-ignoredResourceForeground',
        className,
      )}
      {...rest}
    >
      {leading}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing}
    </div>
  );
}

interface TreeRowProps extends Omit<ListRowProps, 'leading'> {
  depth: number;
  /** undefined = leaf, true/false = folder expanded/collapsed. */
  expanded?: boolean;
  loading?: boolean;
  icon?: ReactNode;
  /** Drop target highlight while dragging over a folder. */
  dragOver?: boolean;
}

export function TreeRow({ depth, expanded, loading, icon, dragOver, className, ...rest }: TreeRowProps) {
  const folder = expanded !== undefined;
  return (
    <ListRow
      indent={8 + depth * 12}
      aria-expanded={expanded}
      className={cn(dragOver && 'bg-list-activeSelectionBackground outline outline-1 -outline-offset-1 outline-focusBorder', className)}
      leading={
        <>
          <span className="flex size-4 shrink-0 items-center justify-center text-descriptionForeground">
            {loading ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              folder && <ChevronRight size={14} className={cn('transition-transform', expanded && 'rotate-90')} />
            )}
          </span>
          {icon}
        </>
      }
      {...rest}
    />
  );
}
