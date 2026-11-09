import type { ScreenDef } from '../../app/screen';
import { ChatComposer } from './ChatComposer';
import { ChatErrors } from './ChatErrors';
import { ChatHistory } from './ChatHistory';
import { Checkpoints } from './Checkpoints';
import { CommandConfirm } from './CommandConfirm';
import { Conversation } from './Conversation';
import { EditReview } from './EditReview';
import { EmptyChatScreen } from './EmptyChatScreen';
import { ToolCalls } from './ToolCalls';

const group = 'Stage 6 — AI Agent';

export const STAGE6: ScreenDef[] = [
  { id: 's6-1', group, title: 'S6.1 Empty chat', component: EmptyChatScreen, states: { 'no-key': 'API key not set', ready: 'Ready' } },
  { id: 's6-2', group, title: 'S6.2 Chat header and composer', component: ChatComposer, states: { default: 'Agent mode', ask: 'Ask mode', model: 'Model picker', thinking: 'Thinking level', streaming: 'Stop' } },
  { id: 's6-3', group, title: 'S6.3 Conversation', component: Conversation, states: { done: 'Finished', thought: 'Thought summary', streaming: 'Streaming' } },
  { id: 's6-4', group, title: 'S6.4 Tool calls', component: ToolCalls },
  { id: 's6-5', group, title: 'S6.5 Edit review', component: EditReview },
  { id: 's6-6', group, title: 'S6.6 Command confirmation', component: CommandConfirm },
  { id: 's6-7', group, title: 'S6.7 Checkpoints', component: Checkpoints, states: { default: 'Revert action', confirm: 'Confirmation' } },
  { id: 's6-8', group, title: 'S6.8 Errors', component: ChatErrors, states: { retry: '429/503 retry', fallback: 'Validation fallback' } },
  { id: 's6-9', group, title: 'S6.9 Chat history', component: ChatHistory },
];
