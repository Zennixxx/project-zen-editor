import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MenuPanel, type MenuEntry } from '../../ui';

interface Props {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  entries: MenuEntry[];
}

/** A menu that opens above its trigger, for controls pinned to the bottom of the panel. */
export function UpMenu({ trigger, entries }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} className="relative min-w-0" onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}>
      {trigger({ open, toggle: () => setOpen((value) => !value) })}
      {open && (
        <div className="absolute bottom-full left-0 z-20 mb-1">
          <MenuPanel entries={entries} onClose={() => setOpen(false)} className="min-w-40" />
        </div>
      )}
    </div>
  );
}
