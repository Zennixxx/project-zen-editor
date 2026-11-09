import { Search } from 'lucide-react';
import { Fragment, useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Input, Kbd, ListRow } from '../ui';

export interface QuickPickItem {
  label: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  shortcut?: string;
  /** Section header shown above this item. */
  group?: string;
  /** Text at the right edge. */
  detail?: ReactNode;
}

interface Props {
  value: string;
  placeholder?: string;
  items: QuickPickItem[];
  /** Index of the highlighted row. */
  active: number;
  empty?: string;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
  onPick: (index: number) => void;
  onHover: (index: number) => void;
}

/** Highlights the characters of `query` found in order inside `text`. */
export function Match({ text, query }: { text: string; query: string }) {
  const lowered = query.toLowerCase();
  const chars = [...text];
  const hits = new Set<number>();
  let q = 0;
  chars.forEach((char, i) => {
    if (q < lowered.length && char.toLowerCase() === lowered[q]) {
      hits.add(i);
      q += 1;
    }
  });
  return (
    <>
      {chars.map((char, i) =>
        hits.has(i) ? (
          <span key={i} className="text-list-highlightForeground font-semibold">
            {char}
          </span>
        ) : (
          char
        ),
      )}
    </>
  );
}

/** Highlights the code points at `hits`, as computed by the backend's fuzzy matcher. */
export function Hits({ text, hits }: { text: string; hits: ReadonlySet<number> }) {
  return (
    <>
      {[...text].map((char, i) =>
        hits.has(i) ? (
          <span key={i} className="text-list-highlightForeground font-semibold">
            {char}
          </span>
        ) : (
          char
        ),
      )}
    </>
  );
}

/** Command Palette style picker centered under the titlebar. */
export function QuickPick({ value, placeholder, items, active, empty, onChange, onKeyDown, onPick, onHover }: Props) {
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <div className="bg-editorWidget-background border-editorWidget-border shadow-palette absolute top-[38px] left-1/2 w-[600px] max-w-[calc(100%-32px)] -translate-x-1/2 rounded-lg border p-1.5">
      <Input
        autoFocus
        value={value}
        placeholder={placeholder}
        leading={<Search size={14} />}
        className="focus-within:border-focusBorder"
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div ref={list} role="listbox" className="mt-1.5 max-h-[320px] overflow-auto">
        {items.length === 0 && <div className="text-descriptionForeground px-3 py-2">{empty}</div>}
        {items.map((item, i) => (
          <Fragment key={i}>
            {item.group && <div className="text-descriptionForeground mt-1 px-2 py-0.5 text-2xs font-medium tracking-wide uppercase">{item.group}</div>}
            <ListRow
              selected={i === active}
              leading={item.icon}
              className="rounded-md"
              onMouseMove={() => onHover(i)}
              onClick={() => onPick(i)}
              trailing={
                <>
                  {item.detail && <span className="text-descriptionForeground shrink-0 text-xs">{item.detail}</span>}
                  {item.shortcut && item.shortcut.split(' ').map((key) => <Kbd key={key}>{key}</Kbd>)}
                </>
              }
            >
              {item.label}
              {item.description && <span className="text-descriptionForeground ml-2 text-xs">{item.description}</span>}
            </ListRow>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
