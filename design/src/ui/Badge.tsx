import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

type BadgeTone = 'accent' | 'neutral' | 'error' | 'warning' | 'success';

const TONES: Record<BadgeTone, string> = {
  accent: 'bg-badge-background text-badge-foreground',
  neutral: 'bg-chip-background text-chip-foreground',
  error: 'bg-danger-background text-danger-foreground',
  warning: 'bg-editorWarning-foreground text-editor-background',
  success: 'bg-success-foreground text-editor-background',
};

/** Counter or short status label. */
export function Badge({ tone = 'accent', children, className }: { tone?: BadgeTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1.5 text-2xs font-medium', TONES[tone], className)}>
      {children}
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-flex h-4 items-center rounded-sm border border-keybindingLabel-border bg-keybindingLabel-background px-1 font-mono text-2xs text-keybindingLabel-foreground',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

interface ChipProps {
  icon?: ReactNode;
  children: ReactNode;
  onRemove?: () => void;
  className?: string;
}

/** Context chip such as `@file`, selection or problems in the chat composer. */
export function Chip({ icon, children, onRemove, className }: ChipProps) {
  return (
    <span className={cn('inline-flex h-5 max-w-48 items-center gap-1 rounded-md bg-chip-background px-1.5 text-xs text-chip-foreground', className)}>
      {icon}
      <span className="truncate">{children}</span>
      {onRemove && (
        <button type="button" aria-label="Remove" onClick={onRemove} className="rounded-sm text-descriptionForeground transition-colors hover:text-foreground">
          <X size={12} />
        </button>
      )}
    </span>
  );
}
