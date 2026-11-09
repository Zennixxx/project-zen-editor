import { Check, Minus } from 'lucide-react';
import { useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from './cn';

interface LabeledProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  label?: ReactNode;
  description?: ReactNode;
}

const ROW = 'group inline-flex items-start gap-2 has-[:disabled]:pointer-events-none has-[:disabled]:opacity-40';
const FOCUS = 'focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-focusBorder';

function Text({ label, description }: Pick<LabeledProps, 'label' | 'description'>) {
  if (!label) return null;
  return (
    <span className="flex flex-col">
      <span className="text-foreground">{label}</span>
      {description && <span className="text-descriptionForeground text-xs">{description}</span>}
    </span>
  );
}

interface CheckboxProps extends LabeledProps {
  indeterminate?: boolean;
}

export function Checkbox({ label, description, indeterminate, className, ...rest }: CheckboxProps) {
  return (
    <label className={cn(ROW, className)}>
      <span className="relative mt-0.5 flex size-4 shrink-0 items-center justify-center">
        <input
          type="checkbox"
          ref={(el) => {
            if (el) el.indeterminate = !!indeterminate;
          }}
          className={cn(
            'peer size-4 cursor-pointer appearance-none rounded-sm border border-checkbox-border bg-checkbox-background transition-colors',
            'hover:border-disabledForeground checked:border-checkbox-selectBackground checked:bg-checkbox-selectBackground',
            'indeterminate:border-checkbox-selectBackground indeterminate:bg-checkbox-selectBackground',
            FOCUS,
          )}
          {...rest}
        />
        <Check
          size={12}
          strokeWidth={3}
          className="pointer-events-none absolute text-checkbox-foreground opacity-0 peer-checked:opacity-100 peer-indeterminate:hidden"
        />
        <Minus size={12} strokeWidth={3} className="pointer-events-none absolute hidden text-checkbox-foreground peer-indeterminate:block" />
      </span>
      <Text label={label} description={description} />
    </label>
  );
}

export function Radio({ label, description, className, ...rest }: LabeledProps) {
  return (
    <label className={cn(ROW, className)}>
      <span className="relative mt-0.5 flex size-4 shrink-0 items-center justify-center">
        <input
          type="radio"
          className={cn(
            'peer size-4 cursor-pointer appearance-none rounded-full border border-checkbox-border bg-checkbox-background transition-colors',
            'hover:border-disabledForeground checked:border-checkbox-selectBackground',
            FOCUS,
          )}
          {...rest}
        />
        <span className="pointer-events-none absolute size-2 rounded-full bg-checkbox-selectBackground opacity-0 peer-checked:opacity-100" />
      </span>
      <Text label={label} description={description} />
    </label>
  );
}

export function Toggle({ label, description, className, ...rest }: LabeledProps) {
  return (
    <label className={cn(ROW, className)}>
      <span className="relative mt-px flex h-4 w-7 shrink-0 items-center">
        <input
          type="checkbox"
          role="switch"
          className={cn(
            'peer h-4 w-7 cursor-pointer appearance-none rounded-full border border-checkbox-border bg-checkbox-background transition-colors',
            'hover:border-disabledForeground checked:border-checkbox-selectBackground checked:bg-checkbox-selectBackground',
            FOCUS,
          )}
          {...rest}
        />
        <span className="pointer-events-none absolute left-0.5 size-3 rounded-full bg-descriptionForeground transition-all peer-checked:left-3.5 peer-checked:bg-checkbox-foreground" />
      </span>
      <Text label={label} description={description} />
    </label>
  );
}

interface SegmentedProps<T extends string> {
  options: { value: T; label: ReactNode; title?: string; disabled?: boolean }[];
  value: T;
  onChange?: (value: T) => void;
  className?: string;
}

export function Segmented<T extends string>({ options, value, onChange, className }: SegmentedProps<T>) {
  const [current, setCurrent] = useState(value);
  return (
    <div role="radiogroup" className={cn('inline-flex h-7 gap-0.5 rounded-md border border-input-border bg-input-background p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          title={o.title}
          aria-checked={o.value === current}
          disabled={o.disabled}
          onClick={() => {
            setCurrent(o.value);
            onChange?.(o.value);
          }}
          className={cn(
            'flex items-center justify-center gap-1.5 rounded-sm px-2.5 text-descriptionForeground transition-colors',
            'hover:text-foreground aria-checked:bg-inputOption-activeBackground aria-checked:text-inputOption-activeForeground',
            'disabled:pointer-events-none disabled:opacity-40',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
