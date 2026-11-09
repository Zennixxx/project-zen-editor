import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { BundledLanguage, SpecialLanguage, ThemedToken } from 'shiki';
import { tokenize } from './shiki';
import { useResolvedTheme } from './useTheme';

const FONT_ITALIC = 1;
const FONT_BOLD = 2;
const FONT_UNDERLINE = 4;

const LINE_HEIGHT = 'var(--zen-code-line-height) * 1em';

export const CODE_STYLE = {
  fontFamily: 'var(--zen-font-code)',
  fontSize: 'var(--zen-font-size-code)',
  lineHeight: 'var(--zen-code-line-height)',
  fontVariantLigatures: 'var(--zen-code-ligatures)',
  WebkitFontSmoothing: 'var(--zen-code-font-smoothing)',
} as const;

export interface CharRange {
  line: number;
  /** 0-based column. */
  from: number;
  to: number;
}

export interface CodeWidget {
  line: number;
  column?: number;
  /** Below the line by default. */
  above?: boolean;
  node: ReactNode;
}

export interface CodeDecorations {
  /** 1-based line shown as the current line. */
  activeLine?: number;
  /** Glyph margin content by line: breakpoints, lightbulbs. */
  glyphs?: Record<number, ReactNode>;
  quickDiff?: Record<number, 'added' | 'modified' | 'deleted'>;
  /** Whole-line background classes by line. */
  lineClass?: Record<number, string>;
  /** Inline content after the line text. */
  after?: Record<number, ReactNode>;
  squiggles?: (CharRange & { kind: 'error' | 'warning' })[];
  selections?: CharRange[];
  /** Spaces per indent level; draws guides when set. */
  indentGuides?: number;
  minimap?: boolean;
  widgets?: CodeWidget[];
  /** Scrolls so this line is near the top. */
  revealLine?: number;
}

export type CodeLanguage = BundledLanguage | SpecialLanguage;

interface Props extends CodeDecorations {
  code: string;
  lang: CodeLanguage;
}

function plainLines(code: string): ThemedToken[][] {
  return code.split('\n').map((content) => [{ content, offset: 0 }]);
}

export function useCodeTokens(code: string, lang: CodeLanguage): ThemedToken[][] {
  const theme = useResolvedTheme();
  const [lines, setLines] = useState<ThemedToken[][]>(() => plainLines(code));

  useEffect(() => {
    let cancelled = false;
    tokenize(code, lang, theme.textMate).then((tokens) => {
      if (!cancelled && tokens) setLines(tokens);
    });
    return () => {
      cancelled = true;
    };
  }, [code, lang, theme.textMate]);

  return lines;
}

export function Tokens({ line }: { line: ThemedToken[] }) {
  return (
    <>
      {line.map((token, j) => (
        <span
          key={j}
          style={{
            color: token.color,
            fontStyle: token.fontStyle && token.fontStyle & FONT_ITALIC ? 'italic' : undefined,
            fontWeight: token.fontStyle && token.fontStyle & FONT_BOLD ? 600 : undefined,
            textDecoration: token.fontStyle && token.fontStyle & FONT_UNDERLINE ? 'underline' : undefined,
          }}
        >
          {token.content}
        </span>
      ))}
    </>
  );
}

const QUICK_DIFF_CLASS = {
  added: 'bg-editorGutter-addedBackground',
  modified: 'bg-editorGutter-modifiedBackground',
  deleted: 'bg-editorGutter-deletedBackground',
};

/** Indent level per line; blank lines take the level of the next non-blank line. */
function indentLevels(code: string, size: number): number[] {
  const lines = code.split('\n');
  const levels = new Array<number>(lines.length).fill(0);
  let next = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const text = lines[i] ?? '';
    if (text.trim()) next = Math.floor((text.length - text.trimStart().length) / size);
    levels[i] = next;
  }
  return levels;
}

function Minimap({ lines, activeLine }: { lines: ThemedToken[][]; activeLine?: number }) {
  return (
    <div className="relative w-[var(--zen-code-minimap-width)] shrink-0 overflow-hidden py-2 opacity-70 select-none" aria-hidden>
      {lines.map((line, i) => (
        <div key={i} className={`flex h-[var(--zen-code-minimap-line-height)] ${i + 1 === activeLine ? 'bg-editor-lineHighlightBackground' : ''}`}>
          {line.map((token, j) => (
            <span
              key={j}
              className="h-[2px] shrink-0"
              style={{ width: token.content.length, background: token.content.trim() ? token.color : undefined }}
            />
          ))}
        </div>
      ))}
      <div className="bg-scrollbarSlider-background absolute inset-x-0 top-2 h-20" />
    </div>
  );
}

export function CodeView({ code, lang, activeLine, glyphs, quickDiff, lineClass, after, squiggles, selections, indentGuides, minimap, widgets, revealLine }: Props) {
  const lines = useCodeTokens(code, lang);
  const levels = indentGuides ? indentLevels(code, indentGuides) : null;
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scroller.current;
    if (el && revealLine) el.scrollTop = (revealLine - 1) * parseFloat(getComputedStyle(el).lineHeight);
  }, [revealLine, lines]);

  return (
    <div className="bg-editor-background text-editor-foreground flex h-full" style={CODE_STYLE}>
      <div ref={scroller} className="min-w-0 flex-1 overflow-auto py-2">
        <div className="relative min-w-max">
          {lines.map((line, i) => {
            const number = i + 1;
            const active = number === activeLine;
            const marker = quickDiff?.[number];
            return (
              <div key={number} className={`flex whitespace-pre ${active ? 'bg-editor-lineHighlightBackground' : ''} ${lineClass?.[number] ?? ''}`}>
                <span className="relative flex w-[var(--zen-code-gutter-width)] shrink-0 select-none">
                  <span className="flex w-[var(--zen-code-glyph-margin-width)] shrink-0 items-center justify-center">{glyphs?.[number]}</span>
                  <span className={`flex-1 pr-4 text-right ${active ? 'text-editorLineNumber-activeForeground' : 'text-editorLineNumber-foreground'}`}>{number}</span>
                  {marker && <span className={`absolute top-0 right-1.5 bottom-0 w-[3px] ${QUICK_DIFF_CLASS[marker]}`} />}
                </span>
                <span className="relative pr-6">
                  {levels &&
                    indentGuides &&
                    Array.from({ length: levels[i] ?? 0 }, (_, level) => (
                      <span key={level} className="bg-editorIndentGuide-background1 absolute inset-y-0 w-px" style={{ left: `${level * indentGuides}ch` }} />
                    ))}
                  {selections
                    ?.filter((s) => s.line === number)
                    .map((s) => (
                      <span key={s.from} className="bg-editor-selectionBackground absolute inset-y-0" style={{ left: `${s.from}ch`, width: `${s.to - s.from}ch` }} />
                    ))}
                  <span className="relative">
                    <Tokens line={line} />
                  </span>
                  {after?.[number]}
                  {squiggles
                    ?.filter((s) => s.line === number)
                    .map((s) => (
                      <span
                        key={s.from}
                        className={`absolute inset-y-0 text-transparent underline decoration-wavy ${s.kind === 'error' ? 'decoration-editorError-foreground' : 'decoration-editorWarning-foreground'}`}
                        style={{ left: `${s.from}ch` }}
                      >
                        {' '.repeat(s.to - s.from)}
                      </span>
                    ))}
                </span>
              </div>
            );
          })}
          {widgets?.map((widget, i) => (
            <div
              key={i}
              className="absolute z-20"
              style={{
                left: `calc(var(--zen-code-gutter-width) + ${widget.column ?? 0}ch)`,
                ...(widget.above
                  ? { bottom: `calc(100% - ${widget.line - 1} * ${LINE_HEIGHT})` }
                  : { top: `calc(${widget.line} * ${LINE_HEIGHT})` }),
              }}
            >
              {widget.node}
            </div>
          ))}
        </div>
      </div>
      {minimap && <Minimap lines={lines} activeLine={activeLine} />}
    </div>
  );
}
