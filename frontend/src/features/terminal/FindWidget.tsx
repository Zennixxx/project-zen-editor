import type { ISearchOptions } from '@xterm/addon-search';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { IconButton, Input } from '../../ui';
import { getInstance, searchDecorations } from './instances';
import { closeFind, useTerminals } from './store';

function Toggle({ label, text, pressed, onClick }: { label: string; text: string; pressed: boolean; onClick: () => void }) {
  return (
    <IconButton label={label} pressed={pressed} size="sm" className="size-5 font-mono text-[10px]" onClick={onClick}>
      {text}
    </IconButton>
  );
}

function validRegex(source: string): boolean {
  try {
    new RegExp(source);
    return true;
  } catch {
    return false;
  }
}

interface Results {
  index: number;
  count: number;
}

function counterText(query: string, results: Results | null): string {
  if (!query || !results) return '';
  if (results.count === 0) return 'No results';
  return results.index < 0 ? `${results.count}+` : `${results.index + 1} of ${results.count}`;
}

/** Find box of one terminal, driven by its search addon. */
export function FindWidget({ id }: { id: string }) {
  const tick = useTerminals((state) => state.find?.tick);
  const widget = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [regex, setRegex] = useState(false);
  const [results, setResults] = useState<Results | null>(null);
  const invalid = regex && query !== '' && !validRegex(query);

  useEffect(() => {
    const field = widget.current?.querySelector('input');
    field?.focus();
    field?.select();
  }, [tick]);

  useEffect(() => {
    const search = getInstance(id)?.search;
    if (!search) return;
    const subscription = search.onDidChangeResults(({ resultIndex, resultCount }) => setResults({ index: resultIndex, count: resultCount }));
    return () => {
      subscription.dispose();
      search.clearDecorations();
    };
  }, [id]);

  const options = (incremental = false): ISearchOptions => ({ caseSensitive: matchCase, wholeWord, regex, incremental, decorations: searchDecorations() });

  useEffect(() => {
    const search = getInstance(id)?.search;
    if (!search) return;
    if (!query || invalid) {
      search.clearDecorations();
      return;
    }
    search.findNext(query, { caseSensitive: matchCase, wholeWord, regex, incremental: true, decorations: searchDecorations() });
  }, [id, query, matchCase, wholeWord, regex, invalid]);

  const step = (backwards: boolean) => {
    const search = getInstance(id)?.search;
    if (!search || !query || invalid) return;
    if (backwards) search.findPrevious(query, options());
    else search.findNext(query, options());
  };

  const close = () => {
    getInstance(id)?.search.clearDecorations();
    closeFind();
    getInstance(id)?.term.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') step(event.shiftKey);
    else if (event.key === 'Escape') close();
    else return;
    event.preventDefault();
  };

  return (
    <div ref={widget} className="bg-editorWidget-background border-editorWidget-border shadow-menu absolute top-1 right-4 z-10 flex items-center gap-1 rounded-md border p-1">
      <Input
        value={query}
        placeholder="Find"
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        aria-label="Find in terminal"
        aria-invalid={invalid || undefined}
        className="w-52"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
        trailing={
          <>
            <Toggle label="Match Case" text="Aa" pressed={matchCase} onClick={() => setMatchCase(!matchCase)} />
            <Toggle label="Match Whole Word" text="ab" pressed={wholeWord} onClick={() => setWholeWord(!wholeWord)} />
            <Toggle label="Use Regular Expression" text=".*" pressed={regex} onClick={() => setRegex(!regex)} />
          </>
        }
      />
      <span className="text-descriptionForeground min-w-14 px-1 text-xs whitespace-nowrap">{counterText(invalid ? '' : query, results)}</span>
      <IconButton label="Previous Match" size="sm" onClick={() => step(true)}>
        <ArrowUp size={14} />
      </IconButton>
      <IconButton label="Next Match" size="sm" onClick={() => step(false)}>
        <ArrowDown size={14} />
      </IconButton>
      <IconButton label="Close" size="sm" onClick={close}>
        <X size={14} />
      </IconButton>
    </div>
  );
}
