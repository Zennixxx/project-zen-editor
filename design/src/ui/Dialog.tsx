import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { IconButton } from './Button';

interface DialogProps {
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose?: () => void;
  /** Renders only the panel, without the backdrop (component sheet and screen mockups). */
  inline?: boolean;
  className?: string;
}

export function Dialog({ title, children, footer, onClose, inline, className }: DialogProps) {
  const panel = (
    <div
      role="dialog"
      aria-label={title}
      className={cn('w-[440px] max-w-full rounded-lg border border-editorWidget-border bg-editorWidget-background shadow-dialog', className)}
    >
      <div className="flex h-10 items-center justify-between pr-2 pl-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {onClose && (
          <IconButton label="Close" size="sm" onClick={onClose}>
            <X size={14} />
          </IconButton>
        )}
      </div>
      <div className="px-4 pb-4 text-foreground">{children}</div>
      {footer && <div className="flex justify-end gap-2 px-4 pb-4">{footer}</div>}
    </div>
  );

  if (inline) return panel;
  return (
    <div
      className="fixed inset-0 z-40 flex items-start justify-center bg-canvas-background/70 pt-[15vh]"
      onKeyDown={(e) => e.key === 'Escape' && onClose?.()}
    >
      {panel}
    </div>
  );
}
