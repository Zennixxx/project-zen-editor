import type { ReactNode } from 'react';
import { TERMINAL_LINES, type TermSpan, type Tone } from '../mock/terminal';

const TONE: Record<Tone, string> = {
  fg: 'text-terminal-foreground',
  muted: 'text-terminal-ansiBrightBlack',
  success: 'text-terminal-ansiGreen',
  error: 'text-terminal-ansiRed',
  warning: 'text-terminal-ansiYellow',
  info: 'text-terminal-ansiBlue',
};

const MARK = {
  match: 'bg-terminal-findMatchHighlightBackground',
  current: 'bg-terminal-findMatchBackground outline outline-1 outline-focusBorder',
};

interface Props {
  lines?: TermSpan[][];
  /** Widget shown at the top right, the terminal find box. */
  widget?: ReactNode;
}

export function TerminalPanel({ lines = TERMINAL_LINES, widget }: Props) {
  return (
    <div className="bg-terminal-background relative h-full">
      <div className="h-full overflow-auto px-3 py-2" style={{ fontFamily: 'var(--zen-font-code)', fontSize: 'var(--zen-font-size-code)', lineHeight: 1.4 }}>
        {lines.map((line, i) => (
          <div key={i} className="min-h-[1.4em] whitespace-pre">
            {line.map((span, j) => (
              <span key={j} className={`${TONE[span.tone ?? 'fg']} ${span.mark ? MARK[span.mark] : ''}`}>
                {span.text}
              </span>
            ))}
            {i === lines.length - 1 && <span className="bg-terminalCursor-foreground ml-px inline-block h-[1.1em] w-[0.55em] align-text-bottom" />}
          </div>
        ))}
      </div>
      {widget && <div className="absolute top-1 right-4 z-10">{widget}</div>}
    </div>
  );
}
