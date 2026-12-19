import { ChevronRight, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { EmptyState, IconButton, Input } from '../../ui';
import { clearConsole, evaluateConsole, startDebug, useDebug } from './store';

const CONSOLE_TONE: Record<string, string> = {
  in: 'text-foreground',
  out: 'text-debug-consoleOutputForeground',
  err: 'text-debug-consoleErrorForeground',
  log: 'text-descriptionForeground',
};

const FOLLOW_SLACK_PX = 24;

export function DebugConsoleView() {
  useEffect(startDebug, []);
  const entries = useDebug((s) => s.snapshot.console);
  const state = useDebug((s) => s.snapshot.state);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState(-1);
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [entries]);

  const submit = () => {
    const expr = input.trim();
    if (!expr) return;
    setHistory((prev) => (prev[0] === expr ? prev : [expr, ...prev.slice(0, 49)]));
    setHistIdx(-1);
    setInput('');
    following.current = true;
    void evaluateConsole(expr);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'ArrowUp' && history.length > 0) {
      event.preventDefault();
      const next = Math.min(histIdx + 1, history.length - 1);
      setHistIdx(next);
      setInput(history[next] ?? '');
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (histIdx <= 0) {
        setHistIdx(-1);
        setInput('');
      } else {
        const next = histIdx - 1;
        setHistIdx(next);
        setInput(history[next] ?? '');
      }
    }
  };

  return (
    <div className="bg-panel-background flex h-full flex-col font-mono text-xs leading-5">
      <div className="flex shrink-0 items-center justify-end px-3 pt-1">
        <IconButton label="Clear Console" size="sm" onClick={clearConsole}>
          <Trash2 size={14} />
        </IconButton>
      </div>
      <div
        ref={scroller}
        className="min-h-0 flex-1 overflow-auto px-3 py-1.5 select-text"
        onScroll={(event) => {
          const el = event.currentTarget;
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_SLACK_PX;
        }}
      >
        {entries.length === 0 ? (
          <EmptyState title="No debug output" description={state === 'idle' ? 'Start debugging to see output and evaluate expressions.' : 'Waiting for output from the debuggee.'} />
        ) : (
          entries.map((entry) => (
            <div key={entry.seq} className={`whitespace-pre-wrap break-words ${CONSOLE_TONE[entry.kind] ?? 'text-foreground'}`}>
              {entry.kind === 'in' ? '> ' : ''}
              {entry.text}
              {entry.source && (
                <span className="text-descriptionForeground ml-2 text-[11px]">
                  {entry.source}
                  {(entry.line ?? 0) > 0 ? `:${entry.line}` : ''}
                </span>
              )}
            </div>
          ))
        )}
      </div>
      <div className="shrink-0 px-2 pb-2">
        <Input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Evaluate expression"
          leading={<ChevronRight size={13} />}
        />
      </div>
    </div>
  );
}
