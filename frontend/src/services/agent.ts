import { Service } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/agent';
import { isDesktop } from './runtime';

/** Keep in sync with internal/agent (docs: the Stage 6 contract). */
export type AgentMode = 'ask' | 'agent';

export interface ThinkingCaps {
  kind: 'level' | 'budget' | 'none';
  levels: string[];
  canDisable: boolean;
  default: string;
}

export interface Model {
  id: string;
  displayName: string;
  inputTokenLimit: number;
  thinking: ThinkingCaps;
}

export interface ConversationSummary {
  id: string;
  title: string;
  /** RFC3339. */
  updated: string;
  model: string;
}

export interface Confirmation {
  requestId: string;
  kind: 'command' | 'read-env';
  command?: string;
  cwd?: string;
  path?: string;
  decision?: 'allow' | 'deny' | 'always';
}

export type ToolStatus = 'running' | 'done' | 'error' | 'awaiting' | 'denied';

export interface ToolCall {
  id: string;
  name: string;
  /** JSON text. */
  args: string;
  status: ToolStatus;
  summary: string;
  result: string;
  confirm?: Confirmation;
}

export interface Part {
  kind: 'text' | 'thought' | 'tool';
  text?: string;
  tool?: ToolCall;
}

export interface Usage {
  prompt: number;
  candidates: number;
  thoughts: number;
  cached: number;
  total: number;
}

export interface ContextItem {
  kind: 'file' | 'folder' | 'selection' | 'activeFile' | 'problems';
  path?: string;
  text?: string;
  startLine?: number;
  endLine?: number;
}

export interface Turn {
  id: string;
  role: 'user' | 'model';
  parts: Part[];
  usage?: Usage;
  context?: ContextItem[];
  error?: string;
  stopped?: boolean;
}

export interface FileEdit {
  /** Absolute. */
  path: string;
  rel: string;
  kind: 'create' | 'modify' | 'delete';
  original: string;
  proposed: string;
  status: 'pending' | 'accepted' | 'rejected';
}

export interface Conversation {
  id: string;
  title: string;
  model: string;
  mode: AgentMode;
  thinking: string;
  turns: Turn[];
  pendingEdits: FileEdit[];
  running: boolean;
}

export interface SendRequest {
  conversationId: string;
  text: string;
  mode: AgentMode;
  model: string;
  /** One of the model's thinking levels, or empty for the model default. */
  thinking: string;
  context: ContextItem[];
}

export type AgentEventType = 'turn-start' | 'text' | 'thought' | 'tool' | 'usage' | 'edits' | 'retry' | 'notice' | 'error' | 'turn-end';

export interface AgentEvent {
  conversationId: string;
  turnId: string;
  type: AgentEventType;
  text?: string;
  tool?: ToolCall;
  usage?: Usage;
  edits?: FileEdit[];
  retry?: { attempt: number; delaySec: number; reason: string };
  notice?: string;
  error?: string;
  stopped?: boolean;
}

export type Decision = 'allow' | 'deny' | 'always';

/** The generated binding of `agent.Service`; the only place that depends on it. */
interface Backend {
  HasAPIKey(): Promise<boolean>;
  SetAPIKey(key: string): Promise<void>;
  ClearAPIKey(): Promise<void>;
  Models(): Promise<Model[] | null>;
  Conversations(): Promise<ConversationSummary[] | null>;
  NewConversation(): Promise<string>;
  Open(id: string): Promise<Conversation>;
  DeleteConversation(id: string): Promise<void>;
  Send(request: SendRequest): Promise<string>;
  Stop(conversationId: string): Promise<void>;
  ResolveEdit(conversationId: string, path: string, accept: boolean): Promise<void>;
  ResolveAllEdits(conversationId: string, accept: boolean): Promise<void>;
  Resolve(conversationId: string, requestId: string, decision: Decision): Promise<void>;
  RevertTo(conversationId: string, turnId: string): Promise<void>;
}

const DESKTOP_ONLY = 'The AI agent is available in the desktop app only';

function backend(): Promise<Backend> {
  // Go types enums as string and slices as nullable; the fields are the same.
  return Promise.resolve(Service as unknown as Backend);
}

function desktop<T>(call: (service: Backend) => Promise<T>): Promise<T> {
  return isDesktop() ? backend().then(call) : Promise.reject(new Error(DESKTOP_ONLY));
}

export const hasAPIKey = async (): Promise<boolean> => (isDesktop() ? (await backend()).HasAPIKey() : false);
export const setAPIKey = (key: string): Promise<void> => desktop((service) => service.SetAPIKey(key));
export const clearAPIKey = (): Promise<void> => desktop((service) => service.ClearAPIKey());
export const agentModels = async (): Promise<Model[]> =>
  isDesktop() ? ((await (await backend()).Models()) ?? []).map((model) => ({ ...model, thinking: { ...model.thinking, levels: model.thinking.levels ?? [] } })) : [];
export const agentConversations = async (): Promise<ConversationSummary[]> => (isDesktop() ? ((await (await backend()).Conversations()) ?? []) : []);
export const newConversation = (): Promise<string> => desktop((service) => service.NewConversation());
/** Go encodes empty slices as null. */
const normalized = (conv: Conversation): Conversation => ({
  ...conv,
  turns: (conv.turns ?? []).map((turn) => ({ ...turn, parts: turn.parts ?? [] })),
  pendingEdits: conv.pendingEdits ?? [],
});

export const openConversation = (id: string): Promise<Conversation> => desktop((service) => service.Open(id)).then(normalized);
export const deleteConversation = (id: string): Promise<void> => desktop((service) => service.DeleteConversation(id));
export const sendMessage = (request: SendRequest): Promise<string> => desktop((service) => service.Send(request));
export const stopTurn = (conversationId: string): Promise<void> => desktop((service) => service.Stop(conversationId));
export const resolveEdit = (conversationId: string, path: string, accept: boolean): Promise<void> => desktop((service) => service.ResolveEdit(conversationId, path, accept));
export const resolveAllEdits = (conversationId: string, accept: boolean): Promise<void> => desktop((service) => service.ResolveAllEdits(conversationId, accept));
export const resolveConfirmation = (conversationId: string, requestId: string, decision: Decision): Promise<void> => desktop((service) => service.Resolve(conversationId, requestId, decision));
export const revertTo = (conversationId: string, turnId: string): Promise<void> => desktop((service) => service.RevertTo(conversationId, turnId));
