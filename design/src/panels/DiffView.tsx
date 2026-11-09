import { CODE_STYLE, Tokens, useCodeTokens } from '../app/CodeView';
import type { BundledLanguage, ThemedToken } from 'shiki';
import type { DiffRow, DiffSide } from '../mock/workspace';

type Tone = 'context' | 'inserted' | 'removed';

const LINE_CLASS: Record<Tone, string> = {
  context: '',
  inserted: 'bg-diffEditor-insertedLineBackground',
  removed: 'bg-diffEditor-removedLineBackground',
};

const RANGE_CLASS: Record<Tone, string> = {
  context: '',
  inserted: 'bg-diffEditor-insertedTextBackground',
  removed: 'bg-diffEditor-removedTextBackground',
};

function Line({ side, tokens, tone, sign }: { side?: DiffSide; tokens?: ThemedToken[]; tone: Tone; sign?: string }) {
  if (!side) return <div className="wb-diff-filler h-[calc(var(--zen-code-line-height)*1em)]" />;
  return (
    <div className={`flex whitespace-pre ${LINE_CLASS[tone]}`}>
      <span className="text-editorLineNumber-foreground w-[var(--zen-code-diff-line-number-width)] shrink-0 pr-2 text-right select-none">{side.n}</span>
      <span className="text-descriptionForeground w-[var(--zen-code-diff-sign-width)] shrink-0 select-none">{sign}</span>
      <span className="relative pr-4">
        {side.range && <span className={`absolute inset-y-0 ${RANGE_CLASS[tone]}`} style={{ left: `${side.range[0]}ch`, width: `${side.range[1] - side.range[0]}ch` }} />}
        <span className="relative">{tokens ? <Tokens line={tokens} /> : side.text}</span>
      </span>
    </div>
  );
}

/** Token lines for one side, indexed by row. */
function useSideTokens(rows: DiffRow[], lang: BundledLanguage, side: 'left' | 'right'): (ThemedToken[] | undefined)[] {
  const present = rows.map((row) => row[side]?.text);
  const tokens = useCodeTokens(present.filter((t) => t !== undefined).join('\n'), lang);
  let next = 0;
  return present.map((text) => (text === undefined ? undefined : tokens[next++]));
}

interface Props {
  rows: DiffRow[];
  lang: BundledLanguage;
  mode: 'side' | 'inline';
}

export function DiffView({ rows, lang, mode }: Props) {
  const left = useSideTokens(rows, lang, 'left');
  const right = useSideTokens(rows, lang, 'right');

  if (mode === 'inline') {
    return (
      <div className="bg-editor-background text-editor-foreground h-full overflow-auto py-2" style={CODE_STYLE}>
        {rows.flatMap((row, i) => {
          if (!row.changed) return [<Line key={i} side={row.right} tokens={right[i]} tone="context" />];
          return [
            row.left && <Line key={`${i}l`} side={row.left} tokens={left[i]} tone="removed" sign="−" />,
            row.right && <Line key={`${i}r`} side={row.right} tokens={right[i]} tone="inserted" sign="+" />,
          ];
        })}
      </div>
    );
  }

  return (
    <div className="bg-editor-background text-editor-foreground grid h-full grid-cols-2 overflow-auto py-2" style={CODE_STYLE}>
      {(['left', 'right'] as const).map((side) => (
        <div key={side} className="border-diffEditor-border min-w-0 overflow-hidden border-r last:border-r-0">
          {rows.map((row, i) => (
            <Line key={i} side={row[side]} tokens={(side === 'left' ? left : right)[i]} tone={!row.changed ? 'context' : side === 'left' ? 'removed' : 'inserted'} />
          ))}
        </div>
      ))}
    </div>
  );
}
