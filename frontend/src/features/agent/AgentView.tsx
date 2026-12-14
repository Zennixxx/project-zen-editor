import { History as HistoryIcon, RotateCcw, Sparkles, SquarePen } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { ContextItem, FileEdit, Turn } from '../../services/agent';
import { showDialog } from '../../store/overlays';
import { Button, Chip, IconButton, Spinner } from '../../ui';
import { Composer } from './Composer';
import { ContextPicker } from './ContextPicker';
import { chipLabel } from './context';
import { openAgentDiff } from './diff';
import { History } from './History';
import { Markdown } from './Markdown';
import { formatTokens, modelOf } from './model';
import { Banner, ConfirmCard, EditCard, StreamingDots, ThoughtSummary, ToolCard, UserMessage } from './Parts';
import { contextTokens, textOf, type ConvState } from './reducer';
import { SetupCard } from './Setup';
import { answerConfirmation, attachAgent, currentConv, decideAllEdits, decideEdit, newChat, revertChat, setDraft, startAgent, useAgent } from './store';
import { useWorkspace } from '../../store/workspace';

const SUGGESTIONS = ['Explain this project', 'Find the bug in the failing test', 'Summarize my uncommitted changes', 'Write tests for the active file'];
const STICK_PX = 48;

async function confirmRevert(turnId: string): Promise<void> {
  const choice = await showDialog(
    'Revert to this point?',
    <p className="text-descriptionForeground text-xs">Restores the files changed by this message and the ones after it, and removes this message and everything that followed.</p>,
    [
      { label: 'Cancel', value: false },
      { label: 'Revert', value: true, variant: 'danger' },
    ],
  );
  if (choice) await revertChat(turnId);
}

function ContextChips({ items }: { items: ContextItem[] }) {
  const folder = useWorkspace((state) => state.folder);
  return (
    <div className="flex flex-wrap justify-end gap-1">
      {items.map((item, i) => (
        <Chip key={i}>{chipLabel(item, folder)}</Chip>
      ))}
    </div>
  );
}

function UserTurn({ turn, canRevert }: { turn: Turn; canRevert: boolean }) {
  const revert = canRevert && !turn.id.startsWith('local-');
  return (
    <div className="flex flex-col gap-1">
      {turn.context && turn.context.length > 0 && <ContextChips items={turn.context} />}
      <UserMessage
        actions={
          revert && (
            <button type="button" className="text-textLink-foreground hover:text-textLink-activeForeground flex items-center gap-1 text-xs" onClick={() => void confirmRevert(turn.id)}>
              <RotateCcw size={12} /> Revert to this point
            </button>
          )
        }
      >
        {textOf(turn)}
      </UserMessage>
    </div>
  );
}

function ModelTurn({ turn, streaming }: { turn: Turn; streaming: boolean }) {
  const nodes: ReactNode[] = [];
  let tools: ReactNode[] = [];
  const flushTools = (key: string) => {
    if (tools.length > 0)
      nodes.push(
        <div key={key} className="flex flex-col gap-1.5">
          {tools}
        </div>,
      );
    tools = [];
  };
  turn.parts.forEach((part, i) => {
    if (part.kind === 'tool' && part.tool) {
      tools.push(
        part.tool.confirm ? <ConfirmCard key={part.tool.id} tool={part.tool} onDecide={(id, decision) => void answerConfirmation(id, decision, part.tool?.confirm?.kind === 'command')} /> : <ToolCard key={part.tool.id} tool={part.tool} />,
      );
      return;
    }
    flushTools(`tools-${i}`);
    if (!part.text) return;
    if (part.kind === 'thought') nodes.push(<ThoughtSummary key={i} text={part.text} streaming={streaming && i === turn.parts.length - 1} />);
    else nodes.push(<Markdown key={i} text={part.text} />);
  });
  flushTools('tools-end');
  return (
    <>
      {nodes}
      {turn.error && (
        <Banner kind="error" title="The request failed">
          {turn.error}
        </Banner>
      )}
      {turn.stopped && <div className="text-descriptionForeground text-xs italic">Stopped</div>}
    </>
  );
}

function Conversation({ state }: { state: ConvState }) {
  const { conv, retry, notices } = state;
  const last = conv.turns.at(-1);
  const usage = conv.turns.findLast((turn) => turn.usage)?.usage;
  return (
    <>
      {conv.turns.map((turn, i) =>
        turn.role === 'user' ? <UserTurn key={turn.id} turn={turn} canRevert={!conv.running} /> : <ModelTurn key={turn.id} turn={turn} streaming={conv.running && i === conv.turns.length - 1} />,
      )}
      {notices.map((notice, i) => (
        <Banner key={i} kind="warning" title="Notice">
          {notice}
        </Banner>
      ))}
      {retry && (
        <Banner kind="error" title={retry.reason || 'The request failed'}>
          Retrying in {retry.delaySec} s (attempt {retry.attempt}).
        </Banner>
      )}
      {conv.pendingEdits.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {conv.pendingEdits.map((edit: FileEdit) => (
            <EditCard
              key={edit.path}
              edit={edit}
              onAccept={() => void decideEdit(edit.path, true)}
              onReject={() => void decideEdit(edit.path, false)}
              onOpen={() => openAgentDiff({ conversationId: conv.id, path: edit.path })}
            />
          ))}
        </div>
      )}
      {conv.running && !retry && <StreamingDots tokens={last?.role === 'model' && usage ? formatTokens(usage.total) : undefined} />}
    </>
  );
}

function EmptyChat() {
  const hasKey = useAgent((state) => state.hasKey);
  const editingKey = useAgent((state) => state.editingKey);
  if (hasKey === null) {
    return (
      <div className="mt-8 flex justify-center">
        <Spinner />
      </div>
    );
  }
  if (!hasKey || editingKey) return <SetupCard />;
  return (
    <div className="mt-8 flex flex-col items-center gap-3">
      <Sparkles size={26} className="text-disabledForeground" />
      <div className="text-descriptionForeground text-center text-xs">Ask about this workspace or let the agent make changes. Edits always go through a diff review.</div>
      <div className="flex w-full flex-col gap-1">
        {SUGGESTIONS.map((text) => (
          <Button key={text} variant="ghost" className="justify-start font-normal" onClick={() => setDraft(text)}>
            {text}
          </Button>
        ))}
      </div>
    </div>
  );
}

function EditsBar({ edits }: { edits: FileEdit[] }) {
  const pending = edits.filter((edit) => edit.status === 'pending').length;
  if (pending === 0) return null;
  return (
    <div className="bg-editorWidget-background border-editorWidget-border mx-2 flex shrink-0 items-center justify-between rounded-md border px-2 py-1.5 text-xs">
      <span>
        {pending} {pending === 1 ? 'file' : 'files'} changed
      </span>
      <span className="flex gap-1.5">
        <Button className="h-6" onClick={() => void decideAllEdits(false)}>
          Reject all
        </Button>
        <Button variant="primary" className="h-6" onClick={() => void decideAllEdits(true)}>
          Accept all
        </Button>
      </span>
    </div>
  );
}

export function AgentView() {
  const view = useAgent((state) => state.view);
  const state = useAgent((agent) => currentConv(agent));
  const models = useAgent((agent) => agent.models);
  const preferred = useAgent((agent) => agent.prefs.model);
  const editingKey = useAgent((agent) => agent.editingKey);
  const [picker, setPicker] = useState<'file' | 'folder' | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);

  useEffect(() => {
    startAgent();
    void attachAgent();
  }, []);

  // Follow the stream unless the reader scrolled up.
  useLayoutEffect(() => {
    const element = scroller.current;
    if (element && stuck.current) element.scrollTop = element.scrollHeight;
  }, [state]);

  const conv = state?.conv;
  const running = conv?.running ?? false;
  const edits = conv?.pendingEdits ?? [];
  const blocked = edits.some((edit) => edit.status === 'pending') ? 'Accept or reject the proposed edits to continue' : '';
  const model = modelOf(models, conv?.model || preferred);
  const used = conv ? contextTokens(conv) : 0;
  const tokens = used > 0 ? `${formatTokens(used)}${model ? ` / ${formatTokens(model.inputTokenLimit)}` : ''} tokens` : '';

  return (
    <div className="wb-side text-chat-agentForeground relative flex h-full flex-col overflow-hidden">
      {view === 'history' ? (
        <History />
      ) : (
        <>
          <div className="text-descriptionForeground h-row flex shrink-0 items-center justify-between gap-1 px-3 text-xs">
            <span className="flex min-w-0 items-center gap-1.5">
              <Sparkles size={13} className="shrink-0" />
              <span className="truncate">{conv?.title || 'New chat'}</span>
            </span>
            <span className="flex shrink-0 items-center gap-0.5">
              {tokens && <span className="pr-1 whitespace-nowrap">{tokens}</span>}
              <IconButton label="New chat" size="sm" onClick={newChat}>
                <SquarePen size={14} />
              </IconButton>
              <IconButton label="Chat history" size="sm" onClick={() => useAgent.setState({ view: 'history' })}>
                <HistoryIcon size={14} />
              </IconButton>
            </span>
          </div>
          <div
            ref={scroller}
            className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-3 py-2 text-[13px] leading-relaxed"
            onScroll={(event) => {
              const element = event.currentTarget;
              stuck.current = element.scrollHeight - element.scrollTop - element.clientHeight < STICK_PX;
            }}
          >
            {state && conv && conv.turns.length > 0 && !editingKey ? <Conversation state={state} /> : <EmptyChat />}
          </div>
          <EditsBar edits={edits} />
          <Composer running={running} blocked={blocked} onPick={setPicker} />
        </>
      )}
      {picker && <ContextPicker kind={picker} onClose={() => setPicker(null)} />}
    </div>
  );
}
