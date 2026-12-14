import type { AgentEvent, Conversation, ContextItem, Part, Turn } from '../../services/agent';

export interface RetryInfo {
  attempt: number;
  delaySec: number;
  reason: string;
}

/** A conversation plus what only the live stream knows about it. */
export interface ConvState {
  conv: Conversation;
  retry: RetryInfo | null;
  /** Shown under the turns until the next turn starts. */
  notices: string[];
}

export type Convs = Record<string, ConvState>;

export const freshConv = (conv: Conversation): ConvState => ({ conv, retry: null, notices: [] });

const withTurns = (state: ConvState, turns: Turn[]): ConvState => ({ ...state, conv: { ...state.conv, turns } });

/** Index of the model turn an event belongs to, appending it when it is new. */
function modelTurnAt(turns: Turn[], turnId: string): [Turn[], number] {
  const found = turns.findIndex((turn) => turn.id === turnId && turn.role === 'model');
  if (found >= 0) return [turns, found];
  // The backend may name the model turn after the user turn it answers.
  const id = turns.some((turn) => turn.id === turnId) ? `${turnId}:model` : turnId;
  const existing = turns.findIndex((turn) => turn.id === id);
  if (existing >= 0) return [turns, existing];
  return [[...turns, { id, role: 'model', parts: [] }], turns.length];
}

function appendText(parts: Part[], kind: 'text' | 'thought', text: string): Part[] {
  const last = parts.at(-1);
  if (last?.kind === kind) return [...parts.slice(0, -1), { ...last, text: (last.text ?? '') + text }];
  return [...parts, { kind, text }];
}

function upsertTool(parts: Part[], tool: NonNullable<AgentEvent['tool']>): Part[] {
  const index = parts.findIndex((part) => part.kind === 'tool' && part.tool?.id === tool.id);
  if (index < 0) return [...parts, { kind: 'tool', tool }];
  return parts.map((part, i) => (i === index ? { ...part, tool } : part));
}

function mapTurn(state: ConvState, turnId: string, change: (turn: Turn) => Turn): ConvState {
  const [turns, index] = modelTurnAt(state.conv.turns, turnId);
  return withTurns(
    state,
    turns.map((turn, i) => (i === index ? change(turn) : turn)),
  );
}

/** Applies one backend event; events of conversations that are not loaded are ignored. */
export function applyAgentEvent(convs: Convs, event: AgentEvent): Convs {
  const state = convs[event.conversationId];
  if (!state) return convs;
  return { ...convs, [event.conversationId]: reduce(state, event) };
}

function reduce(state: ConvState, event: AgentEvent): ConvState {
  const { turnId } = event;
  switch (event.type) {
    case 'turn-start':
      return { ...mapTurn({ ...state, conv: { ...state.conv, running: true } }, turnId, (turn) => turn), retry: null, notices: [] };
    case 'text':
    case 'thought': {
      const kind = event.type;
      const next = mapTurn(state, turnId, (turn) => ({ ...turn, parts: appendText(turn.parts, kind, event.text ?? '') }));
      return { ...next, retry: null };
    }
    case 'tool': {
      const { tool } = event;
      if (!tool) return state;
      return { ...mapTurn(state, turnId, (turn) => ({ ...turn, parts: upsertTool(turn.parts, tool) })), retry: null };
    }
    case 'usage':
      return mapTurn(state, turnId, (turn) => ({ ...turn, usage: event.usage }));
    case 'edits':
      return { ...state, conv: { ...state.conv, pendingEdits: event.edits ?? [] } };
    case 'retry':
      return event.retry ? { ...state, retry: event.retry } : state;
    case 'notice':
      return event.notice ? { ...state, notices: [...state.notices, event.notice] } : state;
    case 'error':
      return { ...mapTurn(state, turnId, (turn) => ({ ...turn, error: event.error ?? 'Unknown error' })), retry: null };
    case 'turn-end': {
      const next = mapTurn({ ...state, conv: { ...state.conv, running: false } }, turnId, (turn) => (event.stopped ? { ...turn, stopped: true } : turn));
      return { ...next, retry: null };
    }
  }
}

/** Shows the user's message right away; `reconcileUserTurn` swaps in the backend id. */
export function addUserTurn(convs: Convs, conversationId: string, localId: string, text: string, context: ContextItem[]): Convs {
  const state = convs[conversationId];
  if (!state) return convs;
  const turn: Turn = { id: localId, role: 'user', parts: [{ kind: 'text', text }], context };
  const next = withTurns({ ...state, retry: null, notices: [] }, [...state.conv.turns, turn]);
  return { ...convs, [conversationId]: { ...next, conv: { ...next.conv, running: true } } };
}

export function reconcileUserTurn(convs: Convs, conversationId: string, localId: string, turnId: string): Convs {
  const state = convs[conversationId];
  if (!state) return convs;
  return {
    ...convs,
    [conversationId]: withTurns(
      state,
      state.conv.turns.map((turn) => (turn.id === localId ? { ...turn, id: turnId } : turn)),
    ),
  };
}

export function dropTurn(convs: Convs, conversationId: string, turnId: string): Convs {
  const state = convs[conversationId];
  if (!state) return convs;
  const next = withTurns(
    state,
    state.conv.turns.filter((turn) => turn.id !== turnId),
  );
  return { ...convs, [conversationId]: { ...next, conv: { ...next.conv, running: false } } };
}

/** Plain text of a turn without thoughts and tools. */
export const textOf = (turn: Turn): string =>
  turn.parts
    .filter((part) => part.kind === 'text')
    .map((part) => part.text ?? '')
    .join('');

/** Tokens of the latest request, which is how much of the context window the conversation fills. */
export function contextTokens(conv: Conversation): number {
  return conv.turns.findLast((turn) => turn.usage)?.usage?.total ?? 0;
}
