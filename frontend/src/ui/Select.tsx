import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';

export interface SelectOption {
  value: string;
  label: string;
  icon?: ReactNode;
  hint?: string;
  disabled?: boolean;
}

interface SelectProps {
  options: SelectOption[];
  value: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
  /** Renders the list open (component sheet). */
  defaultOpen?: boolean;
  className?: string;
  'data-force'?: string;
}

export function Select({ options, value, onChange, disabled, invalid, defaultOpen, className, ...rest }: SelectProps) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const [current, setCurrent] = useState(value);
  const ref = useRef<HTMLDivElement>(null);
  const active = onChange ? value : current;
  const selected = options.find((o) => o.value === active);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} className={cn('relative', className)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex h-7 w-full items-center gap-2 rounded-md border border-dropdown-border bg-dropdown-background px-2 text-left text-dropdown-foreground transition-colors',
          'hover:border-disabledForeground focus-visible:border-focusBorder focus-visible:outline-none aria-expanded:border-focusBorder',
          'disabled:pointer-events-none disabled:opacity-40 aria-invalid:border-inputValidation-errorBorder',
        )}
        {...rest}
      >
        {selected?.icon}
        <span className="min-w-0 flex-1 truncate">{selected?.label}</span>
        <ChevronDown size={14} className="text-descriptionForeground shrink-0" />
      </button>
      {open && (
        <ul role="listbox" className="absolute top-full right-0 left-0 z-20 mt-1 rounded-lg border border-menu-border bg-menu-background p-1 shadow-menu">
          {options.map((o) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === active}
              aria-disabled={o.disabled || undefined}
              onClick={() => {
                if (o.disabled) return;
                setCurrent(o.value);
                onChange?.(o.value);
                setOpen(false);
              }}
              className="flex h-6 items-center gap-2 rounded-md px-2 text-menu-foreground hover:bg-menu-selectionBackground aria-disabled:pointer-events-none aria-disabled:opacity-40"
            >
              {o.icon}
              <span className="flex-1 truncate">{o.label}</span>
              {o.hint && <span className="text-descriptionForeground text-xs">{o.hint}</span>}
              <Check size={13} className={o.value === active ? 'opacity-100' : 'opacity-0'} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
