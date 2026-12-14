import { Brain, Check, ChevronRight, CircleAlert, FileDiff, FilePlus, FileText, Folder, Pencil, Search, SquareTerminal, Trash2, TriangleAlert, X, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { fileIconUrl } from '../../icons/fileIcons';
import type { Confirmation, FileEdit, ToolCall } from '../../services/agent';
import { Badge, Button, IconButton, Spinner } from '../../ui';
import { baseName } from '../explorer/store';
import { Markdown } from './Markdown';
import { editPreview, toolArg } from './model';

const MONO = { fontFamily: 'var(--zen-font-code)' };

export function UserMessage({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="group/msg flex flex-col items-end gap-1">
      <div className="bg-chat-userBackground text-chat-userForeground rounded-lg px-3 py-2 break-words whitespace-pre-wrap">{children}</div>
      {actions}
    </div>
  );
}

export function ThoughtSummary({ text, streaming }: { text: string; streaming: boolean }) {
  const [open, setOpen] = useState(false);
  const summary = streaming
    ? 'Thinking…'
    : (text
        .trim()
        .split('\n')[0]
        ?.replace(/[*_`#]/g, '')
        .trim() ??
        '') ||
      'Thought';
  return (
    <div className="text-chat-thoughtForeground text-xs">
      <button type="button" aria-expanded={open} className="flex w-full items-center gap-1.5 text-left" onClick={() => setOpen((value) => !value)}>
        <ChevronRight size={12} className={`shrink-0 ${open ? 'rotate-90' : ''}`} />
        <Brain size={12} className="shrink-0" />
        <span className="truncate italic">{summary}</span>
      </button>
      {open && (
        <div className="border-chat-thoughtBorder mt-1 ml-1.5 border-l pl-3 leading-relaxed">
          <Markdown text={text} />
        </div>
      )}
    </div>
  );
}

const TOOL_ICON: Record<string, LucideIcon> = {
  grep: Search,
  find_files: Search,
  list_dir: Folder,
  replace_in_file: Pencil,
  create_file: FilePlus,
  delete_file: Trash2,
  run_command: SquareTerminal,
};

export function ToolCard({ tool }: { tool: ToolCall }) {
  const failed = tool.status === 'error' || tool.status === 'denied';
  const [open, setOpen] = useState(failed);
  const Icon = TOOL_ICON[tool.name] ?? FileText;
  const body = tool.result.trim();
  return (
    <div className={`text-chat-toolForeground rounded border text-xs ${failed ? 'border-chat-toolErrorBorder' : 'border-chat-toolBorder'}`}>
      <button type="button" aria-expanded={open} disabled={!body} className="flex w-full items-center gap-2 px-2 py-1 text-left" onClick={() => setOpen((value) => !value)}>
        <ChevronRight size={12} className={`shrink-0 ${open ? 'rotate-90' : ''} ${body ? '' : 'opacity-30'}`} />
        <Icon size={12} className="shrink-0" />
        <span className="text-chat-toolNameForeground shrink-0" style={MONO}>
          {tool.name}
        </span>
        <span className="min-w-0 flex-1 truncate" style={MONO}>
          {toolArg(tool)}
        </span>
        {tool.status === 'running' ? (
          <Spinner size={12} />
        ) : failed ? (
          <span className="flex shrink-0 items-center gap-1">
            {tool.status === 'denied' && 'Denied'}
            <CircleAlert size={13} className="text-editorError-foreground" />
          </span>
        ) : (
          <span className="shrink-0">{tool.summary}</span>
        )}
      </button>
      {open && body && (
        <div className="border-chat-toolBorder text-chat-toolNameForeground max-h-36 overflow-auto border-t px-2 py-1.5 whitespace-pre" style={MONO}>
          {body}
        </div>
      )}
    </div>
  );
}

const DECIDED: Record<NonNullable<Confirmation['decision']>, string> = { allow: 'Allowed', deny: 'Denied', always: 'Always allowed' };

export function ConfirmCard({ tool, onDecide }: { tool: ToolCall; onDecide: (requestId: string, decision: 'allow' | 'deny' | 'always') => void }) {
  const { confirm } = tool;
  if (!confirm) return <ToolCard tool={tool} />;
  const isCommand = confirm.kind === 'command';
  const waiting = tool.status === 'awaiting';
  return (
    <div className="border-focusBorder rounded-md border text-xs">
      <div className="text-descriptionForeground flex items-center gap-1.5 px-2.5 pt-2">
        <SquareTerminal size={13} />
        <span className="font-medium">{isCommand ? tool.name : 'Read .env file'}</span>
        {waiting ? 'needs your approval' : confirm.decision && <span className="ml-auto">{DECIDED[confirm.decision]}</span>}
      </div>
      <pre className="bg-input-background mx-2.5 mt-2 overflow-auto rounded-sm px-2 py-1.5 break-all whitespace-pre-wrap" style={MONO}>
        {isCommand ? confirm.command : confirm.path}
      </pre>
      {isCommand && confirm.cwd && (
        <div className="text-descriptionForeground mx-2.5 mt-1.5 truncate" style={MONO} title={confirm.cwd}>
          cwd: {confirm.cwd}
        </div>
      )}
      {waiting ? (
        <div className="flex gap-1.5 p-2.5">
          <Button variant="primary" className="h-6" onClick={() => onDecide(confirm.requestId, 'allow')}>
            Allow
          </Button>
          <Button className="h-6" onClick={() => onDecide(confirm.requestId, 'deny')}>
            Deny
          </Button>
          {isCommand && (
            <Button variant="ghost" className="ml-auto h-6 min-w-0" title="Allow this command, and the same command with extra arguments, without asking again" onClick={() => onDecide(confirm.requestId, 'always')}>
              <span className="truncate">Always allow</span>
            </Button>
          )}
        </div>
      ) : (
        <div className="h-2.5" />
      )}
    </div>
  );
}

export function Banner({ kind, title, children }: { kind: 'error' | 'warning'; title: string; children?: ReactNode }) {
  const Icon = kind === 'error' ? CircleAlert : TriangleAlert;
  return (
    <div className={`bg-editorWidget-background rounded-md border px-2.5 py-2 text-xs ${kind === 'error' ? 'border-inputValidation-errorBorder' : 'border-editorWarning-foreground'}`}>
      <div className="flex items-center gap-1.5 font-medium">
        <Icon size={13} className={`shrink-0 ${kind === 'error' ? 'text-editorError-foreground' : 'text-editorWarning-foreground'}`} />
        <span className="min-w-0 break-words">{title}</span>
      </div>
      {children && <div className="text-descriptionForeground mt-1 break-words">{children}</div>}
    </div>
  );
}

export function StreamingDots({ tokens }: { tokens?: string }) {
  return (
    <span className="text-descriptionForeground flex items-center gap-1.5 text-xs">
      <Spinner size={12} /> Generating…
      {tokens && <Badge tone="neutral">{tokens}</Badge>}
    </span>
  );
}

interface EditCardProps {
  edit: FileEdit;
  onAccept: () => void;
  onReject: () => void;
  onOpen: () => void;
}

export function EditCard({ edit, onAccept, onReject, onOpen }: EditCardProps) {
  const preview = editPreview(edit);
  const resolved = edit.status !== 'pending';
  const name = baseName(edit.rel);
  return (
    <div className="border-editorWidget-border overflow-hidden rounded border text-xs">
      <div className="flex h-7 items-center gap-1.5 pr-1 pl-2">
        <img src={fileIconUrl(name)} alt="" className="size-4 shrink-0" />
        <button type="button" title={`Open diff of ${edit.rel}`} className="min-w-0 flex-1 truncate text-left hover:underline" onClick={onOpen}>
          {edit.rel}
        </button>
        {edit.kind !== 'modify' && <span className="text-descriptionForeground capitalize">{edit.kind}</span>}
        <span className="text-gitDecoration-addedResourceForeground">+{preview.added}</span>
        <span className="text-gitDecoration-deletedResourceForeground">−{preview.removed}</span>
        {resolved ? (
          <span className={`flex items-center gap-1 px-1 capitalize ${edit.status === 'accepted' ? 'text-success-foreground' : 'text-descriptionForeground'}`}>
            {edit.status === 'accepted' ? <Check size={13} /> : <X size={13} />} {edit.status}
          </span>
        ) : (
          <>
            <IconButton label="Open diff" size="sm" className="size-5" onClick={onOpen}>
              <FileDiff size={13} />
            </IconButton>
            <IconButton label="Reject" size="sm" className="size-5" onClick={onReject}>
              <X size={13} />
            </IconButton>
            <IconButton label="Accept" size="sm" className="text-success-foreground size-5" onClick={onAccept}>
              <Check size={13} />
            </IconButton>
          </>
        )}
      </div>
      {!resolved && preview.lines.length > 0 && (
        <div className="border-editorWidget-border overflow-x-auto border-t py-1 whitespace-pre" style={MONO}>
          {preview.lines.map(([sign, text], i) => (
            <div key={i} className={`px-2 ${sign === '+' ? 'bg-diffEditor-insertedLineBackground' : 'bg-diffEditor-removedLineBackground'}`}>
              {sign} {text}
            </div>
          ))}
          {preview.more > 0 && <div className="text-descriptionForeground px-2">… {preview.more} more changed lines</div>}
        </div>
      )}
    </div>
  );
}
