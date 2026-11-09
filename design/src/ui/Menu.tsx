import { Check, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { cn } from './cn';

export type MenuEntry =
  | { type: 'separator' }
  | {
      type?: 'item';
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      checked?: boolean;
      disabled?: boolean;
      danger?: boolean;
      submenu?: MenuEntry[];
      /** Keeps the submenu open (component sheet). */
      submenuOpen?: boolean;
      /** Forces the hover look (component sheet). */
      highlighted?: boolean;
      onSelect?: () => void;
    };

interface MenuPanelProps {
  entries: MenuEntry[];
  onClose?: () => void;
  className?: string;
}

export function MenuPanel({ entries, onClose, className }: MenuPanelProps) {
  return (
    <div role="menu" className={cn('min-w-48 rounded-lg border border-menu-border bg-menu-background p-1 text-menu-foreground shadow-menu', className)}>
      {entries.map((entry, i) => {
        if (entry.type === 'separator') return <div key={i} role="separator" className="my-1 h-px bg-menu-separatorBackground" />;
        return (
          <div key={entry.label} className="group/item relative">
            <button
              type="button"
              role="menuitem"
              disabled={entry.disabled}
              data-force={entry.highlighted ? 'hover' : undefined}
              onClick={() => {
                entry.onSelect?.();
                if (!entry.submenu) onClose?.();
              }}
              className={cn(
                'flex h-6 w-full items-center gap-2 rounded-md px-2 text-left transition-colors',
                'hover:bg-menu-selectionBackground hover:text-menu-selectionForeground',
                'disabled:pointer-events-none disabled:opacity-40',
                entry.danger && 'text-errorForeground',
              )}
            >
              <span className="flex size-4 shrink-0 items-center justify-center">
                {entry.checked ? <Check size={13} /> : entry.icon}
              </span>
              <span className="flex-1 truncate">{entry.label}</span>
              {entry.shortcut && <span className="text-descriptionForeground font-mono text-2xs">{entry.shortcut}</span>}
              {entry.submenu && <ChevronRight size={13} className="text-descriptionForeground" />}
            </button>
            {entry.submenu && (
              <div
                data-open={entry.submenuOpen || undefined}
                className="absolute top-0 left-full z-10 -mt-1 ml-0.5 hidden group-focus-within/item:block group-hover/item:block data-open:block"
              >
                <MenuPanel entries={entry.submenu} onClose={onClose} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface DropdownMenuProps {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  entries: MenuEntry[];
  align?: 'left' | 'right';
  defaultOpen?: boolean;
}

/** Menu opened from a trigger (hamburger menu, "more" button). */
export function DropdownMenu({ trigger, entries, align = 'left', defaultOpen }: DropdownMenuProps) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: globalThis.MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      {trigger({ open, toggle: () => setOpen(!open) })}
      {open && (
        <div className={cn('absolute top-full z-20 mt-1', align === 'left' ? 'left-0' : 'right-0')}>
          <MenuPanel entries={entries} onClose={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

interface ContextMenuProps {
  entries: MenuEntry[];
  children: ReactNode;
  className?: string;
}

/** Opens a menu at the pointer on right click, inside the wrapped area. */
export function ContextMenu({ entries, children, className }: ContextMenuProps) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);

  const open = (e: MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    setPos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
  };

  return (
    <div className={cn('relative', className)} onContextMenu={open} onMouseDown={() => pos && setPos(null)}>
      {children}
      {pos && (
        <div className="absolute z-20" style={{ left: pos.x, top: pos.y }} onMouseDown={(e) => e.stopPropagation()}>
          <MenuPanel entries={entries} onClose={() => setPos(null)} />
        </div>
      )}
    </div>
  );
}
