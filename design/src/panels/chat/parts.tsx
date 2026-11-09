import { ArrowUp, Brain, ChevronRight, CircleAlert, FileText, Folder, Search, Sparkles, Square, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { CHAT } from '../../mock/chat';
import { Badge, Chip, MenuPanel, Spinner, type MenuEntry } from '../../ui';

export const MONO = { fontFamily: 'var(--zen-font-code)' };

export function InlineCode({ children }: { children: string }) {
  return (
    <code className="bg-chat-codeBackground rounded px-1 py-px text-[0.92em]" style={MONO}>
      {children}
    </code>
  );
}

export function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="bg-chat-codeBackground border-chat-codeBorder mt-2 overflow-auto rounded border p-2 text-[12px]" style={MONO}>
      {children}
    </pre>
  );
}

export function UserMessage({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="group/msg flex flex-col items-end gap-1">
      <div className="bg-chat-userBackground text-chat-userForeground rounded-lg px-3 py-2">{children}</div>
      {actions}
    </div>
  );
}

export function ThoughtSummary({ open, text = CHAT.thought, children }: { open?: boolean; text?: string; children?: ReactNode }) {
  return (
    <div className="text-chat-thoughtForeground text-xs">
      <div className="flex items-center gap-1.5">
        <ChevronRight size={12} className={open ? 'rotate-90' : ''} />
        <Brain size={12} />
        <span className="italic">{text}</span>
      </div>
      {open && <div className="border-chat-thoughtBorder mt-1 ml-1.5 border-l pl-3 leading-relaxed">{children}</div>}
    </div>
  );
}

const TOOL_ICON: Record<string, LucideIcon> = { grep: Search, find_files: Search, list_dir: Folder };

interface ToolCardProps {
  name: string;
  arg: string;
  result?: string;
  error?: boolean;
  running?: boolean;
  /** Expanded body. */
  children?: ReactNode;
}

export function ToolCard({ name, arg, result, error, running, children }: ToolCardProps) {
  const Icon = TOOL_ICON[name] ?? FileText;
  return (
    <div className={`text-chat-toolForeground rounded border text-xs ${error ? 'border-chat-toolErrorBorder' : 'border-chat-toolBorder'}`}>
      <div className="flex items-center gap-2 px-2 py-1">
        <ChevronRight size={12} className={children ? 'rotate-90' : ''} />
        <Icon size={12} />
        <span className="text-chat-toolNameForeground" style={MONO}>
          {name}
        </span>
        <span className="min-w-0 flex-1 truncate" style={MONO}>
          {arg}
        </span>
        {running ? <Spinner size={12} /> : error ? <CircleAlert size={13} className="text-editorError-foreground" /> : <span>{result}</span>}
      </div>
      {children && (
        <div className="border-chat-toolBorder text-chat-toolNameForeground max-h-36 overflow-auto border-t px-2 py-1.5 whitespace-pre" style={MONO}>
          {children}
        </div>
      )}
    </div>
  );
}

export function AgentReply() {
  return (
    <div>
      {CHAT.agentIntro}
      <InlineCode>{CHAT.agentCode}</InlineCode>
      {CHAT.agentOutro}
      <InlineCode>{CHAT.agentCode2}</InlineCode>
      {CHAT.agentEnd}
      <CodeBlock>{CHAT.snippet}</CodeBlock>
    </div>
  );
}

export function Banner({ kind, title, children, actions }: { kind: 'error' | 'warning'; title: string; children?: ReactNode; actions?: ReactNode }) {
  const Icon = kind === 'error' ? CircleAlert : TriangleAlert;
  return (
    <div className={`bg-editorWidget-background rounded-md border px-2.5 py-2 text-xs ${kind === 'error' ? 'border-inputValidation-errorBorder' : 'border-editorWarning-foreground'}`}>
      <div className="flex items-center gap-1.5 font-medium">
        <Icon size={13} className={kind === 'error' ? 'text-editorError-foreground' : 'text-editorWarning-foreground'} />
        {title}
      </div>
      {children && <div className="text-descriptionForeground mt-1">{children}</div>}
      {actions && <div className="mt-2 flex gap-1.5">{actions}</div>}
    </div>
  );
}

const MODEL_MENU: MenuEntry[] = [
  { label: 'gemini-3-pro', checked: true },
  { label: 'gemini-3-flash' },
  { label: 'gemini-2.5-pro' },
  { label: 'gemini-2.5-flash' },
];

const THINKING_MENU: MenuEntry[] = [{ label: 'minimal' }, { label: 'low' }, { label: 'medium', checked: true }, { label: 'high' }];

interface ComposerProps {
  mode?: 'Ask' | 'Agent';
  streaming?: boolean;
  menu?: 'model' | 'thinking';
  placeholder?: string;
  chips?: string[];
}

export function Composer({ mode = 'Agent', streaming, menu, placeholder = 'Ask about your code…', chips = CHAT.chips }: ComposerProps) {
  return (
    <div className="border-editorWidget-border relative m-2 shrink-0 rounded-lg border">
      {menu && (
        <div className="absolute bottom-full left-1 z-20 mb-1">
          <MenuPanel entries={menu === 'model' ? MODEL_MENU : THINKING_MENU} className="min-w-40" />
        </div>
      )}
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1 px-2 pt-2">
          {chips.map((chip) => (
            <Chip key={chip} onRemove={() => undefined}>
              @{chip}
            </Chip>
          ))}
        </div>
      )}
      <div className="text-input-placeholderForeground px-3 py-2 text-[13px]">{placeholder}</div>
      <div className="text-descriptionForeground flex items-center justify-between gap-1 px-2 pb-2 text-[11px]">
        <span className="flex min-w-0 items-center gap-1">
          <span className="border-input-border bg-input-background flex rounded-sm border">
            {(['Ask', 'Agent'] as const).map((m) => (
              <span key={m} className={`rounded-sm px-1.5 py-0.5 ${m === mode ? 'bg-inputOption-activeBackground text-inputOption-activeForeground' : ''}`}>
                {m}
              </span>
            ))}
          </span>
          <button type="button" className={`hover:bg-list-hoverBackground truncate rounded-sm px-1 py-0.5 ${menu === 'model' ? 'bg-list-hoverBackground text-foreground' : ''}`}>
            {CHAT.model}
          </button>
          <button type="button" className={`hover:bg-list-hoverBackground rounded-sm px-1 py-0.5 whitespace-nowrap ${menu === 'thinking' ? 'bg-list-hoverBackground text-foreground' : ''}`}>
            {CHAT.thinking}
          </button>
        </span>
        {streaming ? (
          <button type="button" title="Stop" className="bg-button-secondaryBackground text-button-secondaryForeground flex size-6 shrink-0 items-center justify-center rounded-full">
            <Square size={10} className="fill-current" />
          </button>
        ) : (
          <button type="button" title="Send" className="bg-button-background text-button-foreground flex size-6 shrink-0 items-center justify-center rounded-full">
            <ArrowUp size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

interface ChatFrameProps {
  children: ReactNode;
  composer?: ReactNode;
  /** Pinned above the composer. */
  footer?: ReactNode;
  tokens?: string;
  title?: string;
}

export function ChatFrame({ children, composer = <Composer />, footer, tokens = '12.4k tokens', title = 'Retry loop and OSError handling' }: ChatFrameProps) {
  return (
    <div className="wb-side text-chat-agentForeground flex h-full flex-col overflow-hidden">
      <div className="text-descriptionForeground h-row flex shrink-0 items-center justify-between px-3 text-xs">
        <span className="flex min-w-0 items-center gap-1.5">
          <Sparkles size={13} className="shrink-0" /> <span className="truncate">{title}</span>
        </span>
        <span className="shrink-0 pl-2 whitespace-nowrap">{tokens}</span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-3 py-2 text-[13px] leading-relaxed">{children}</div>
      {footer && <div className="shrink-0 px-2">{footer}</div>}
      {composer}
    </div>
  );
}

export function StreamingDots() {
  return (
    <span className="text-descriptionForeground flex items-center gap-1.5 text-xs">
      <Spinner size={12} /> Generating…
      <Badge tone="neutral">1.2k</Badge>
    </span>
  );
}
