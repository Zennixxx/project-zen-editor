import { describe, expect, it } from 'vitest';
import type { AgentEvent, Conversation, FileEdit, ToolCall } from '../../services/agent';
import { addUserTurn, applyAgentEvent, contextTokens, dropTurn, freshConv, reconcileUserTurn, textOf, type Convs } from './reducer';

const conv = (over: Partial<Conversation> = {}): Conversation => ({ id: 'c1', title: '', model: 'm', mode: 'agent', thinking: '', turns: [], pendingEdits: [], running: false, ...over });
const start = (): Convs => ({ c1: freshConv(conv()) });
const event = (over: Partial<AgentEvent>): AgentEvent => ({ conversationId: 'c1', turnId: 't1', type: 'text', ...over });
const tool = (over: Partial<ToolCall> = {}): ToolCall => ({ id: 'k1', name: 'read_file', args: '{"path":"a.py"}', status: 'running', summary: '', result: '', ...over });
const apply = (convs: Convs, ...events: AgentEvent[]): Convs => events.reduce(applyAgentEvent, convs);
const turns = (convs: Convs) => convs.c1?.conv.turns ?? [];

describe('applyAgentEvent', () => {
  it('starts a model turn and marks the conversation running', () => {
    const next = apply(start(), event({ type: 'turn-start' }));
    expect(next.c1?.conv.running).toBe(true);
    expect(turns(next)).toEqual([{ id: 't1', role: 'model', parts: [] }]);
  });

  it('appends text and thought deltas to the open part and starts a new part on a kind change', () => {
    const next = apply(
      start(),
      event({ type: 'turn-start' }),
      event({ type: 'thought', text: 'Look' }),
      event({ type: 'thought', text: 'ing' }),
      event({ type: 'text', text: 'Hel' }),
      event({ type: 'text', text: 'lo' }),
      event({ type: 'thought', text: 'again' }),
    );
    expect(turns(next)[0]?.parts).toEqual([
      { kind: 'thought', text: 'Looking' },
      { kind: 'text', text: 'Hello' },
      { kind: 'thought', text: 'again' },
    ]);
  });

  it('updates a tool call by id instead of adding another', () => {
    const next = apply(
      start(),
      event({ type: 'turn-start' }),
      event({ type: 'tool', tool: tool() }),
      event({ type: 'tool', tool: tool({ id: 'k2', name: 'grep' }) }),
      event({ type: 'tool', tool: tool({ status: 'done', summary: '48 lines', result: 'x' }) }),
    );
    const parts = turns(next)[0]?.parts ?? [];
    expect(parts).toHaveLength(2);
    expect(parts[0]?.tool).toMatchObject({ id: 'k1', status: 'done', summary: '48 lines' });
    expect(parts[1]?.tool?.id).toBe('k2');
  });

  it('does not touch the previous state object', () => {
    const before = apply(start(), event({ type: 'turn-start' }), event({ text: 'a' }));
    const snapshot = JSON.stringify(before);
    apply(before, event({ text: 'b' }));
    expect(JSON.stringify(before)).toBe(snapshot);
  });

  it('replaces the pending edits with the full list of the event', () => {
    const edit = (path: string, status: FileEdit['status']): FileEdit => ({ path, rel: path, kind: 'modify', original: 'a', proposed: 'b', status });
    const first = apply(start(), event({ type: 'edits', edits: [edit('a', 'pending'), edit('b', 'pending')] }));
    expect(first.c1?.conv.pendingEdits).toHaveLength(2);
    const second = apply(first, event({ type: 'edits', edits: [edit('a', 'accepted'), edit('b', 'pending')] }));
    expect(second.c1?.conv.pendingEdits.map((e) => e.status)).toEqual(['accepted', 'pending']);
    expect(apply(second, event({ type: 'edits' })).c1?.conv.pendingEdits).toEqual([]);
  });

  it('stores usage on its turn', () => {
    const usage = { prompt: 10, candidates: 5, thoughts: 1, cached: 0, total: 16 };
    const next = apply(start(), event({ type: 'turn-start' }), event({ type: 'usage', usage }));
    expect(turns(next)[0]?.usage).toEqual(usage);
    expect(contextTokens(next.c1!.conv)).toBe(16);
  });

  it('shows a retry until the stream goes on, and a notice until the next turn', () => {
    let next = apply(start(), event({ type: 'turn-start' }), event({ type: 'retry', retry: { attempt: 2, delaySec: 12, reason: '429' } }), event({ type: 'notice', notice: 'fell back' }));
    expect(next.c1?.retry).toEqual({ attempt: 2, delaySec: 12, reason: '429' });
    expect(next.c1?.notices).toEqual(['fell back']);
    next = apply(next, event({ text: 'ok' }));
    expect(next.c1?.retry).toBeNull();
    expect(next.c1?.notices).toEqual(['fell back']);
    next = apply(next, event({ type: 'turn-start', turnId: 't2' }));
    expect(next.c1?.notices).toEqual([]);
  });

  it('records an error on the turn', () => {
    const next = apply(start(), event({ type: 'turn-start' }), event({ type: 'error', error: 'quota' }));
    expect(turns(next)[0]?.error).toBe('quota');
  });

  it('ends the turn, flagging a stopped one and keeping its partial output', () => {
    const next = apply(
      start(),
      event({ type: 'turn-start' }),
      event({ text: 'partial' }),
      event({ type: 'retry', retry: { attempt: 1, delaySec: 1, reason: 'x' } }),
      event({ type: 'turn-end', stopped: true }),
    );
    expect(next.c1?.conv.running).toBe(false);
    expect(next.c1?.retry).toBeNull();
    expect(turns(next)[0]).toMatchObject({ stopped: true, parts: [{ kind: 'text', text: 'partial' }] });
  });

  it('keeps the user turn when the backend names the model turn after it', () => {
    const base = addUserTurn(start(), 'c1', 'local-1', 'hi', []);
    const settled = reconcileUserTurn(base, 'c1', 'local-1', 'u1');
    const next = apply(settled, event({ type: 'turn-start', turnId: 'u1' }), event({ turnId: 'u1', text: 'hello' }));
    expect(turns(next).map((turn) => [turn.id, turn.role])).toEqual([
      ['u1', 'user'],
      ['u1:model', 'model'],
    ]);
    expect(textOf(turns(next)[1]!)).toBe('hello');
  });

  it('ignores events of conversations that are not loaded', () => {
    const convs = start();
    expect(apply(convs, event({ conversationId: 'other', text: 'x' }))).toBe(convs);
  });
});

describe('optimistic user turn', () => {
  it('adds the message, swaps its id and can drop it again', () => {
    const added = addUserTurn(start(), 'c1', 'local-1', 'hello', [{ kind: 'activeFile', path: 'a.py' }]);
    expect(added.c1?.conv.running).toBe(true);
    expect(turns(added)[0]).toMatchObject({ id: 'local-1', role: 'user', context: [{ kind: 'activeFile', path: 'a.py' }] });
    expect(turns(reconcileUserTurn(added, 'c1', 'local-1', 'u7'))[0]?.id).toBe('u7');
    const dropped = dropTurn(added, 'c1', 'local-1');
    expect(turns(dropped)).toEqual([]);
    expect(dropped.c1?.conv.running).toBe(false);
  });
});
