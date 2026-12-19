import { Events } from '@wailsio/runtime';
import type {
  EditorMovedData,
  FilesChangedData,
  OpenEditorData,
  SearchDoneData,
  SearchFile,
  SearchResultsData,
  TerminalDataData,
  TerminalExitData,
} from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/events';
import type { DebugEvent as RawDebugEvent } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/dap';
import type { State as GitState } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/git';
import type { MessageData as LspMessageData, Progress as LspProgress, ServerStatus as LspServerStatus } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/lsp';
import type { AgentEvent } from './agent';
import { isDesktop } from './runtime';

export type { EditorMovedData, LspMessageData, LspProgress, LspServerStatus, OpenEditorData, SearchFile };

export interface DocumentData {
  path: string;
  text: string;
  dirty: boolean;
  version: number;
  etag: string;
  encoding: string;
  eol: string;
}

export interface DocumentChangedData {
  document: DocumentData;
  origin: string;
}

export interface DocumentClosedData {
  path: string;
  origin: string;
}

/** Keep in sync with internal/events/events.go. */
export const EVENTS = {
  settingsChanged: 'settings:changed',
  keybindingsChanged: 'settings:keybindings-changed',
  themesChanged: 'settings:themes-changed',
  viewDocked: 'window:view-docked',
  filesChanged: 'fs:changed',
  workspaceChanged: 'workspace:changed',
  searchResults: 'search:results',
  searchDone: 'search:done',
  editorOpen: 'editor:open',
  editorMoved: 'editor:moved',
  documentChanged: 'documents:changed',
  documentClosed: 'documents:closed',
  terminalData: 'terminal:data',
  terminalExit: 'terminal:exit',
  terminalChanged: 'terminal:changed',
  gitChanged: 'git:changed',
  lspMessage: 'lsp:message',
  lspStatus: 'lsp:status',
  lspProgress: 'lsp:progress',
  agentEvent: 'agent:event',
  agentConversations: 'agent:conversations',
  dapEvent: 'dap:event',
} as const;

export interface EventPayloads {
  [EVENTS.settingsChanged]: undefined;
  [EVENTS.keybindingsChanged]: undefined;
  [EVENTS.themesChanged]: undefined;
  [EVENTS.viewDocked]: { panel: string };
  [EVENTS.filesChanged]: FilesChangedData;
  [EVENTS.workspaceChanged]: undefined;
  [EVENTS.searchResults]: SearchResultsData;
  [EVENTS.searchDone]: SearchDoneData;
  [EVENTS.editorOpen]: OpenEditorData;
  [EVENTS.editorMoved]: EditorMovedData;
  [EVENTS.documentChanged]: DocumentChangedData;
  [EVENTS.documentClosed]: DocumentClosedData;
  [EVENTS.terminalData]: TerminalDataData;
  [EVENTS.terminalExit]: TerminalExitData;
  [EVENTS.terminalChanged]: undefined;
  [EVENTS.gitChanged]: GitState;
  [EVENTS.lspMessage]: LspMessageData;
  [EVENTS.lspStatus]: LspServerStatus;
  [EVENTS.lspProgress]: LspProgress;
  [EVENTS.agentEvent]: AgentEvent;
  [EVENTS.agentConversations]: undefined;
  [EVENTS.dapEvent]: RawDebugEvent;
}

/** Subscribes to a backend event and returns the unsubscribe function. */
export function onEvent<K extends keyof EventPayloads>(name: K, listener: (data: EventPayloads[K]) => void): () => void {
  if (!isDesktop()) return () => undefined;
  return Events.On(name as string, (event: { data: unknown }) => listener(event.data as EventPayloads[K]));
}

type WindowEvents = Pick<EventPayloads, typeof EVENTS.editorOpen | typeof EVENTS.editorMoved>;

/** Sends an event to the other windows of the app. */
export function emitEvent<K extends keyof WindowEvents>(name: K, data: WindowEvents[K]): void {
  if (isDesktop()) void (Events.Emit as (name: string, data: unknown) => Promise<boolean>)(name, data);
}
