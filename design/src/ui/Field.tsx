import { useEffect, useRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { cn } from './cn';

const FIELD =
  'rounded-md border border-input-border bg-input-background text-input-foreground placeholder:text-input-placeholderForeground ' +
  'transition-colors hover:border-disabledForeground focus-visible:border-focusBorder focus-visible:outline-none ' +
  'disabled:pointer-events-none disabled:opacity-40 aria-invalid:border-inputValidation-errorBorder aria-invalid:bg-inputValidation-errorBackground';

/** Full width unless the caller sets a width class. */
function width(className?: string): string | false {
  return !/(^|\s)w-/.test(className ?? '') && 'w-full';
}

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** Icon or toggles shown inside the field on the left. */
  leading?: ReactNode;
  /** Controls shown inside the field on the right (clear button, regex/case/word toggles). */
  trailing?: ReactNode;
}

export function Input({ leading, trailing, className, ...rest }: InputProps) {
  if (!leading && !trailing) return <input className={cn(FIELD, 'h-7 px-2', width(className), className)} {...rest} />;
  const { 'aria-invalid': invalid, disabled } = rest;
  return (
    <div
      aria-invalid={invalid}
      className={cn(
        'flex h-7 items-center gap-1 rounded-md border border-input-border bg-input-background px-2 transition-colors',
        'hover:border-disabledForeground focus-within:border-focusBorder',
        'aria-invalid:border-inputValidation-errorBorder aria-invalid:bg-inputValidation-errorBackground',
        disabled && 'pointer-events-none opacity-40',
        className,
      )}
    >
      {leading && <span className="text-input-placeholderForeground flex shrink-0 items-center">{leading}</span>}
      <input
        className="text-input-foreground placeholder:text-input-placeholderForeground min-w-0 flex-1 bg-transparent outline-none"
        {...rest}
      />
      {trailing && <span className="flex shrink-0 items-center gap-0.5">{trailing}</span>}
    </div>
  );
}

export function Textarea({ className, rows = 3, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={rows} className={cn(FIELD, 'resize-none px-2 py-1.5', width(className), className)} {...rest} />;
}

interface RenameProps {
  defaultValue: string;
  onCommit?: (value: string) => void;
  onCancel?: () => void;
  error?: boolean;
  className?: string;
}

/** Inline rename for tree rows: selects the base name (without extension) on mount. */
export function InlineRenameInput({ defaultValue, onCommit, onCancel, error, className }: RenameProps) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const dot = defaultValue.lastIndexOf('.');
    el.setSelectionRange(0, dot > 0 ? dot : defaultValue.length);
  }, [defaultValue]);

  return (
    <input
      ref={ref}
      defaultValue={defaultValue}
      aria-invalid={error || undefined}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onCommit?.(e.currentTarget.value);
        if (e.key === 'Escape') onCancel?.();
      }}
      onBlur={(e) => onCommit?.(e.currentTarget.value)}
      className={cn(
        'h-5 min-w-0 flex-1 rounded-sm border border-focusBorder bg-input-background px-1 text-input-foreground outline-none',
        'aria-invalid:border-inputValidation-errorBorder aria-invalid:bg-inputValidation-errorBackground',
        className,
      )}
    />
  );
}
