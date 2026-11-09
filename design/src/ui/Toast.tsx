import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';
import { IconButton } from './Button';
import { ProgressBar } from './Feedback';

export type ToastKind = 'info' | 'warning' | 'error' | 'success';

const ICONS: Record<ToastKind, { icon: ReactNode; color: string }> = {
  info: { icon: <Info size={16} />, color: 'text-editorInfo-foreground' },
  warning: { icon: <TriangleAlert size={16} />, color: 'text-editorWarning-foreground' },
  error: { icon: <CircleAlert size={16} />, color: 'text-editorError-foreground' },
  success: { icon: <CircleCheck size={16} />, color: 'text-success-foreground' },
};

interface ToastProps {
  kind?: ToastKind;
  title: string;
  message?: string;
  /** Action buttons, usually `<Button>` elements. */
  actions?: ReactNode;
  /** 0–100 for determinate progress, `true` for indeterminate. */
  progress?: number | true;
  onClose?: () => void;
  className?: string;
}

export function Toast({ kind = 'info', title, message, actions, progress, onClose, className }: ToastProps) {
  const { icon, color } = ICONS[kind];
  return (
    <div
      role="status"
      className={cn(
        'relative w-[360px] max-w-full overflow-hidden rounded-lg border border-notifications-border bg-notifications-background text-notifications-foreground shadow-float',
        className,
      )}
    >
      <div className="flex gap-2.5 p-3">
        <span className={cn('mt-0.5 shrink-0', color)}>{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{title}</div>
          {message && <p className="text-descriptionForeground mt-0.5 text-xs">{message}</p>}
          {actions && <div className="mt-2 flex gap-2">{actions}</div>}
        </div>
        {onClose && (
          <IconButton label="Dismiss" size="sm" onClick={onClose} className="-mt-1 -mr-1">
            <X size={14} />
          </IconButton>
        )}
      </div>
      {progress !== undefined && <ProgressBar value={progress === true ? undefined : progress} className="absolute right-0 bottom-0 left-0 rounded-none" />}
    </div>
  );
}

export function ToastStack({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-col gap-2', className)}>{children}</div>;
}
