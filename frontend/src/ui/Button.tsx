import type { ButtonHTMLAttributes } from 'react';
import { cn } from './cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-button-background text-button-foreground hover:bg-button-hoverBackground active:brightness-90',
  secondary: 'bg-button-secondaryBackground text-button-secondaryForeground hover:bg-button-secondaryHoverBackground active:brightness-90',
  ghost: 'bg-transparent text-foreground hover:bg-list-hoverBackground active:bg-list-inactiveSelectionBackground',
  danger: 'bg-danger-background text-danger-foreground hover:bg-danger-hoverBackground active:brightness-90',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

export function Button({ variant = 'secondary', className, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-md px-3 font-medium whitespace-nowrap transition-colors',
        'disabled:pointer-events-none disabled:opacity-40',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    />
  );
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  /** Latched state for toggles (panel toggles, regex/case/word switches). */
  pressed?: boolean;
  size?: 'sm' | 'md';
}

export function IconButton({ label, pressed, size = 'md', className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-md transition-colors',
        size === 'md' ? 'size-7' : 'size-6',
        'text-activityBar-inactiveForeground hover:bg-list-hoverBackground hover:text-foreground active:bg-list-inactiveSelectionBackground',
        'aria-pressed:bg-inputOption-activeBackground aria-pressed:text-inputOption-activeForeground',
        'disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
      {...rest}
    />
  );
}
