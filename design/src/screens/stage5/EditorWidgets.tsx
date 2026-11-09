import { Box, Braces, Lightbulb, SquareFunction, Variable, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ScreenProps } from '../../app/screen';
import type { CodeDecorations } from '../../app/CodeView';
import { editorView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { ListRow, MenuPanel } from '../../ui';

const ERROR: NonNullable<CodeDecorations['squiggles']>[number] = { line: 28, from: 30, to: 40, kind: 'error' };

const WIDGET_BOX = 'shadow-menu rounded-md border font-sans text-[length:var(--zen-font-size-ui)] leading-5';
const SUGGEST_BOX = `bg-editorSuggestWidget-background border-editorSuggestWidget-border text-editorSuggestWidget-foreground ${WIDGET_BOX}`;
const HOVER_BOX = `bg-editorHoverWidget-background border-editorHoverWidget-border text-editorHoverWidget-foreground ${WIDGET_BOX}`;

function WidgetBox({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`${HOVER_BOX} ${className}`}>{children}</div>;
}

const COMPLETIONS: { icon: LucideIcon; label: string; detail: string; tone: string }[] = [
  { icon: SquareFunction, label: 'save', detail: '(order: Order) -> None', tone: 'text-symbolIcon-functionForeground' },
  { icon: SquareFunction, label: 'save_many', detail: '(orders: list[Order]) -> None', tone: 'text-symbolIcon-functionForeground' },
  { icon: SquareFunction, label: 'get', detail: '(order_id: int) -> Order', tone: 'text-symbolIcon-functionForeground' },
  { icon: Variable, label: 'session', detail: 'AsyncSession', tone: 'text-symbolIcon-variableForeground' },
  { icon: Box, label: 'Meta', detail: 'class', tone: 'text-symbolIcon-classForeground' },
  { icon: Braces, label: 'config', detail: 'dict[str, Any]', tone: 'text-symbolIcon-variableForeground' },
];

function Completion() {
  return (
    <div className="flex w-80 flex-col gap-1">
      <div className={`${SUGGEST_BOX} p-1`}>
        {COMPLETIONS.map(({ icon: Icon, label, detail, tone }, i) => (
          <ListRow
            key={label}
            className={`rounded-sm ${i === 0 ? 'bg-editorSuggestWidget-selectedBackground text-editorSuggestWidget-selectedForeground' : ''}`}
            leading={<Icon size={14} className={`shrink-0 ${i === 0 ? '' : tone}`} />}
            trailing={<span className="truncate font-mono text-2xs opacity-70">{detail}</span>}
          >
            {label}
          </ListRow>
        ))}
      </div>
      <WidgetBox className="p-2 text-xs">
        <div className="font-mono">async def save(order: Order) -&gt; None</div>
        <p className="text-descriptionForeground mt-1">Persist the order. Raises ConnectionError when the storage is unreachable.</p>
      </WidgetBox>
    </div>
  );
}

function Hover() {
  return (
    <WidgetBox className="w-[420px] p-2 text-xs">
      <div className="font-mono">
        (class) <span className="text-editorHoverWidget-highlightForeground">Decimal</span>(value: str | int = "0", context: Context | None = None)
      </div>
      <p className="text-descriptionForeground mt-2">Floating point class for decimal arithmetic. Module: decimal</p>
      <a className="text-textLink-foreground mt-2 block">Go to Definition</a>
    </WidgetBox>
  );
}

function Signature() {
  return (
    <WidgetBox className="w-[460px] p-2 text-xs">
      <div className="font-mono">
        field(*, <span className="text-editorHoverWidget-highlightForeground font-semibold underline">default_factory: Callable[[], T]</span>, init: bool = True, repr: bool = True) -&gt; T
      </div>
      <p className="text-descriptionForeground mt-1">default_factory: a zero-argument callable that returns the initial value.</p>
    </WidgetBox>
  );
}

const STATES: Record<string, CodeDecorations> = {
  completion: { activeLine: 36, revealLine: 28, widgets: [{ line: 36, column: 37, node: <Completion /> }] },
  hover: { activeLine: 22, widgets: [{ line: 22, column: 31, node: <Hover /> }] },
  signature: { activeLine: 19, widgets: [{ line: 19, column: 12, above: true, node: <Signature /> }] },
  squiggles: { activeLine: 28, revealLine: 26, squiggles: [ERROR, { line: 41, from: 31, to: 90, kind: 'warning' }] },
  actions: {
    activeLine: 28,
    revealLine: 26,
    squiggles: [ERROR],
    glyphs: { 28: <Lightbulb size={13} className="text-editorWarning-foreground" /> },
    widgets: [
      {
        line: 28,
        column: 6,
        node: (
          <div className="font-sans text-[length:var(--zen-font-size-ui)] leading-5">
            <MenuPanel
              className="w-80"
              entries={[
                { label: 'Import "Repository" from orders.repository', highlighted: true },
                { label: 'Add "Repository" to TYPE_CHECKING block' },
                { type: 'separator' },
                { label: 'Ignore this rule on this line' },
                { label: 'Show rule documentation' },
              ]}
            />
          </div>
        ),
      },
    ],
  },
};

export function EditorWidgets({ state }: ScreenProps) {
  return <Workbench panel={null} editors={[[editorView('service.py', { indentGuides: 4, ...STATES[state] })]]} />;
}
