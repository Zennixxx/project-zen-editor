import { create } from 'zustand';
import {
  agentConversations,
  agentModels,
  clearAPIKey,
  deleteConversation,
  hasAPIKey,
  newConversation,
  openConversation,
  resolveAllEdits,
  resolveConfirmation,
  resolveEdit,
  revertTo,
  sendMessage,
  setAPIKey,
  stopTurn,
  type AgentMode,
  type ContextItem,
  type Conversation,
  type ConversationSummary,
  type Decision,
  type Model,
} from '../../services/agent';
import { EVENTS, onEvent } from '../../services/events';
import { notify } from '../../store/notifications';
import { getDock } from '../../workbench/dockInstance';
import { useActiveEditor } from '../editor/activeEditor';
import { addItem, buildContext } from './context';
import { modelOf } from './model';
import { addUserTurn, applyAgentEvent, dropTurn, freshConv, reconcileUserTurn, type ConvState, type Convs } from './reducer';

export interface Prefs {
  model: string;
  thinking: string;
  mode: AgentMode;
}

interface AgentState {
  /** Null until the first answer of the backend. */
  hasKey: boolean | null;
  models: Model[];
  conversations: ConversationSummary[];
  currentId: string | null;
  convs: Convs;
  view: 'chat' | 'history';
  /** Shows the key form although a key is already stored. */
  editingKey: boolean;
  prefs: Prefs;
  /** Chips the user added; the active file comes on top unless dismissed. */
  chips: ContextItem[];
  includeActive: boolean;
  /** The composer's text, kept here so suggestions can fill it and a view change does not lose it. */
  draft: string;
  /** Bumped by "Focus Chat" so the composer takes the keyboard. */
  focusTick: number;
}

const PREFS_KEY = 'zen-agent-prefs';
const CURRENT_KEY = 'zen-agent-current';
const DEFAULT_PREFS: Prefs = { model: '', thinking: '', mode: 'agent' };

// Windows share one origin, so localStorage carries the choices between the main window and a popout.
function readStored(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function writeStored(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The choice just is not remembered.
  }
}

function readPrefs(): Prefs {
  const stored = readStored(PREFS_KEY);
  if (typeof stored !== 'object' || stored === null) return DEFAULT_PREFS;
  const { model, thinking, mode } = stored as Partial<Prefs>;
  return {
    model: typeof model === 'string' ? model : '',
    thinking: typeof thinking === 'string' ? thinking : '',
    mode: mode === 'ask' ? 'ask' : 'agent',
  };
}

export const useAgent = create<AgentState>(() => ({
  hasKey: null,
  models: [],
  conversations: [],
  currentId: null,
  convs: {},
  view: 'chat',
  editingKey: false,
  prefs: readPrefs(),
  chips: [],
  includeActive: true,
  draft: '',
  focusTick: 0,
}));

const get = useAgent.getState;
const set = useAgent.setState;

export const currentConv = (state: AgentState = get()): ConvState | undefined => (state.currentId ? state.convs[state.currentId] : undefined);

export function reportAgentError(title: string, error: unknown): void {
  notify('error', title, String(error).replace(/^Error: /, ''));
}

/** Keeps the remembered choices valid for the models the backend offers. */
export function settlePrefs(prefs: Prefs, models: readonly Model[]): Prefs {
  const model = modelOf(models, prefs.model) ?? models[0];
  if (!model) return prefs;
  const thinking = model.thinking.levels.includes(prefs.thinking) ? prefs.thinking : '';
  return { ...prefs, model: model.id, thinking };
}

function updatePrefs(change: Partial<Prefs>): void {
  const prefs = settlePrefs({ ...get().prefs, ...change }, get().models);
  set({ prefs });
  writeStored(PREFS_KEY, prefs);
}

export const setMode = (mode: AgentMode): void => updatePrefs({ mode });
export const setThinking = (thinking: string): void => updatePrefs({ thinking });
export const setModel = (model: string): void => updatePrefs({ model });

async function loadModels(): Promise<void> {
  try {
    const models = await agentModels();
    set((state) => ({ models, prefs: settlePrefs(state.prefs, models) }));
  } catch (error) {
    reportAgentError('Could not load the models', error);
  }
}

export async function loadConversations(): Promise<void> {
  try {
    set({ conversations: await agentConversations() });
  } catch (error) {
    console.warn('list conversations', error);
  }
}

export async function saveKey(key: string): Promise<void> {
  await setAPIKey(key.trim());
  set({ hasKey: true, editingKey: false });
  await loadModels();
}

export async function removeKey(): Promise<void> {
  await clearAPIKey();
  set({ hasKey: false, models: [] });
}

function storeConversation(conv: Conversation, keep?: ConvState): void {
  const state = freshConv(conv);
  set((current) => ({ convs: { ...current.convs, [conv.id]: keep ? { ...state, retry: keep.retry, notices: keep.notices } : state } }));
}

/** Re-reads a conversation from the backend; a running one is left to its event stream. */
async function refreshConversation(id: string): Promise<void> {
  if (get().convs[id]?.conv.running) return;
  try {
    const conv = await openConversation(id);
    storeConversation(conv, get().convs[id]);
  } catch (error) {
    console.warn('refresh conversation', error);
  }
}

export async function openChat(id: string): Promise<void> {
  try {
    const conv = await openConversation(id);
    storeConversation(conv);
    set({ currentId: id, view: 'chat', chips: [], includeActive: true });
    writeStored(CURRENT_KEY, id);
    if (conv.turns.length > 0) {
      const model = conv.model || get().prefs.model;
      updatePrefs({ model, thinking: conv.thinking, mode: conv.mode });
    }
  } catch (error) {
    reportAgentError('Could not open the conversation', error);
  }
}

export function newChat(): void {
  set({ currentId: null, view: 'chat', chips: [], includeActive: true });
  writeStored(CURRENT_KEY, null);
}

export async function removeChat(id: string): Promise<void> {
  try {
    await deleteConversation(id);
  } catch (error) {
    reportAgentError('Could not delete the conversation', error);
    return;
  }
  set((state) => ({ convs: Object.fromEntries(Object.entries(state.convs).filter(([key]) => key !== id)) }));
  if (get().currentId === id) newChat();
  await loadConversations();
}

let localTurn = 0;

/** Sends the message; false when it was not accepted, so the caller can keep the text. */
export async function sendChat(text: string): Promise<boolean> {
  const { prefs, chips, includeActive } = get();
  if (!prefs.model) {
    notify('warning', 'No model selected', 'The model list is empty.');
    return false;
  }
  let id = get().currentId;
  try {
    if (!id) {
      id = await newConversation();
      const conv: Conversation = { id, title: '', model: prefs.model, mode: prefs.mode, thinking: prefs.thinking, turns: [], pendingEdits: [], running: false };
      storeConversation(conv);
      set({ currentId: id });
      writeStored(CURRENT_KEY, id);
    }
    const context = buildContext(useActiveEditor.getState().path, includeActive, chips);
    const localId = `local-${(localTurn += 1)}`;
    const conversationId = id;
    set((state) => ({ convs: addUserTurn(state.convs, conversationId, localId, text, context), chips: [] }));
    try {
      const turnId = await sendMessage({ conversationId, text, mode: prefs.mode, model: prefs.model, thinking: prefs.thinking, context });
      set((state) => ({ convs: reconcileUserTurn(state.convs, conversationId, localId, turnId) }));
    } catch (error) {
      set((state) => ({ convs: dropTurn(state.convs, conversationId, localId), chips }));
      throw error;
    }
    return true;
  } catch (error) {
    reportAgentError('Could not send the message', error);
    return false;
  }
}

export async function stopChat(): Promise<void> {
  const id = get().currentId;
  if (!id) return;
  try {
    await stopTurn(id);
  } catch (error) {
    reportAgentError('Could not stop the turn', error);
  }
}

async function resolving(title: string, run: (id: string) => Promise<void>, conversationId?: string): Promise<void> {
  const id = conversationId ?? get().currentId;
  if (!id) return;
  try {
    await run(id);
  } catch (error) {
    reportAgentError(title, error);
  }
  await refreshConversation(id);
}

export const decideEdit = (path: string, accept: boolean, conversationId?: string): Promise<void> => resolving('Could not resolve the edit', (id) => resolveEdit(id, path, accept), conversationId);
export const decideAllEdits = (accept: boolean): Promise<void> => resolving('Could not resolve the edits', (id) => resolveAllEdits(id, accept));
export async function answerConfirmation(requestId: string, decision: Decision, isCommand: boolean): Promise<void> {
  // Allowed commands run in a visible terminal tab.
  if (isCommand && decision !== 'deny') void getDock()?.reveal('terminal');
  await resolving('Could not answer the request', (id) => resolveConfirmation(id, requestId, decision));
}
export const revertChat = (turnId: string): Promise<void> => resolving('Could not revert', (id) => revertTo(id, turnId));

export const addChip = (item: ContextItem): void => set((state) => ({ chips: addItem(state.chips, item) }));

export function removeChip(item: ContextItem): void {
  if (item.kind === 'activeFile') set({ includeActive: false });
  else set((state) => ({ chips: state.chips.filter((chip) => chip !== item) }));
}

export const setDraft = (draft: string): void => set({ draft });

export const focusComposer = (): void => set((state) => ({ view: 'chat', focusTick: state.focusTick + 1 }));

let started = false;

/** Follows the backend's events for the lifetime of the window; safe to call more than once. */
export function startAgent(): void {
  if (started) return;
  started = true;
  onEvent(EVENTS.agentEvent, (event) => {
    set((state) => ({ convs: applyAgentEvent(state.convs, event) }));
    if (event.type === 'turn-end') {
      void refreshConversation(event.conversationId);
    }
  });
  onEvent(EVENTS.agentConversations, () => void loadConversations());
  void init();
}

async function init(): Promise<void> {
  try {
    const key = await hasAPIKey();
    set({ hasKey: key });
    if (key) await loadModels();
  } catch (error) {
    set({ hasKey: false });
    console.warn('agent key check', error);
  }
  await loadConversations();
  await attachAgent();
}

/** Called when a view shows the chat; picks up the conversation another window had open. */
export async function attachAgent(): Promise<void> {
  const stored = readStored(CURRENT_KEY);
  const { conversations, currentId } = get();
  const exists = (id: unknown): id is string => typeof id === 'string' && conversations.some((item) => item.id === id);
  if (exists(stored) && stored !== currentId) await openChat(stored);
  else if (currentId === null && conversations[0]) await openChat(conversations[0].id);
}
