import type { editor } from '@codingame/monaco-vscode-editor-api';
import { EVENTS, onEvent, type LspMessageData, type LspServerStatus } from '../../services/events';
import { lspRestart, lspSend, lspServers, lspSetConfiguration, lspStart } from '../../services/lsp';
import { isDesktop } from '../../services/runtime';
import { popoutParams } from '../../services/window';
import { notify } from '../../store/notifications';
import { useSettings } from '../../store/settings';
import { useWorkspace } from '../../store/workspace';
import { modelOf, useDocs } from '../editor/documents';
import { openFile } from '../editor/editors';
import { startMonaco, type MonacoApi } from '../editor/loadMonaco';
import { appendOutput } from '../output/store';
import { setLspSymbolProvider } from '../outline/store';
import { symbolFromMonaco, type OutlineSymbol } from '../outline/symbols';
import { LspClient, type NoticeKind } from './client';
import { EXECUTE_COMMAND } from './convert';
import { notifyMissing } from './install';
import { chooseProject, currentProject } from './pickers';
import { startProblems } from './problems';
import { mergedSettingsJson } from './settings';
import { clearProgress, serversFor, serverLanguages, setProgress, setServers, setServerStatus, useLsp } from './store';
import type { MessageEvent, TransportIO } from './transport';
import { lspUriFromUriPath } from './uri';
import { resolveDocPath } from './bridge';

const CONFIG_WAIT_MS = 2000;

const clients = new Map<string, LspClient>();
/** Servers that were started (or are being started) in this window. */
const requested = new Set<string>();
const notifiedMissing = new Set<string>();
const messageListeners = new Set<(event: MessageEvent) => void>();
let monaco: MonacoApi | null = null;
let started = false;
let serversLoaded: Promise<void> = Promise.resolve();
let configSent: Promise<void> = Promise.resolve();

const io: TransportIO = {
  send: lspSend,
  subscribe: (listener) => {
    messageListeners.add(listener);
    return () => messageListeners.delete(listener);
  },
};

function log(server: string, text: string): void {
  appendOutput(server, text);
}

function folderUri(folder: string): string | null {
  if (!folder) return null;
  const path = folder.replaceAll('\\', '/');
  return lspUriFromUriPath(path.startsWith('/') ? path : `/${path}`);
}

const folderName = (folder: string): string => folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;

function disposeClient(id: string): void {
  clients.get(id)?.dispose();
  clients.delete(id);
}

function ensureClient(status: LspServerStatus): void {
  if (!monaco) return;
  const existing = clients.get(status.id);
  if (existing?.generation === status.generation) return;
  disposeClient(status.id);
  const folder = useWorkspace.getState().folder;
  const client = new LspClient({
    monaco,
    io,
    id: status.id,
    name: status.name,
    generation: status.generation,
    languages: serverLanguages(status),
    folderUri: folderUri(folder),
    folderName: folderName(folder),
    log: (text) => log(status.name, text),
    notice: (kind: NoticeKind, message) => notify(kind, status.name, message),
  });
  clients.set(status.id, client);
  client.start().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    log(status.name, `[Error] initialize failed: ${message}`);
    notify('error', `${status.name} failed to start`, message);
    if (clients.get(status.id) === client) disposeClient(status.id);
  });
}

function onStatus(status: LspServerStatus): void {
  const previous = useLsp.getState().servers[status.id];
  setServerStatus(status);
  if (previous?.state !== status.state) log(status.name, `[Status] ${status.state}${status.message ? `: ${status.message}` : ''}`);

  if (status.state === 'running') {
    ensureClient(status);
    if (status.id === 'csharp-ls' && status.message && !currentProject()) void chooseProject();
    return;
  }
  disposeClient(status.id);
  clearProgress(status.id);
  if (status.state === 'missing' && !notifiedMissing.has(status.id)) {
    notifiedMissing.add(status.id);
    notifyMissing(status, () => void startServer(status.id));
  }
}

function startServer(id: string): Promise<void> {
  requested.add(id);
  return lspStart(id)
    .then(onStatus)
    .catch((error: unknown) => {
      const name = useLsp.getState().servers[id]?.name ?? id;
      log(name, `[Error] start failed: ${String(error)}`);
      notify('error', `Could not start ${name}`, String(error).replace(/^Error: /, ''));
    });
}

export function restartServer(id: string): Promise<void> {
  notifiedMissing.delete(id);
  const status = useLsp.getState().servers[id];
  if (!status || status.state === 'stopped' || status.state === 'missing') return startServer(id);
  return lspRestart(id).catch((error: unknown) => {
    notify('error', `Could not restart ${status.name}`, String(error).replace(/^Error: /, ''));
  });
}

function ensureServersFor(language: string): void {
  void serversLoaded.then(() => configSent).then(() => {
    for (const server of serversFor(language)) if (!requested.has(server.id)) void startServer(server.id);
  });
}

function track(model: editor.ITextModel): void {
  if (model.uri.scheme !== 'file') return;
  ensureServersFor(model.getLanguageId());
  model.onDidChangeLanguage((event) => ensureServersFor(event.newLanguage));
}

function followModels(api: MonacoApi): void {
  api.editor.getModels().forEach(track);
  api.editor.onDidCreateModel(track);
  api.editor.registerCommand(EXECUTE_COMMAND, (_accessor, clientId: string, command: string, args: unknown[] | undefined) => void clients.get(clientId)?.executeCommand(command, args));
  api.editor.registerEditorOpener({
    openCodeEditor(source, resource, selection) {
      if (resource.scheme !== 'file' || source.getModel()?.uri.toString() === resource.toString()) return false;
      const path = resolveDocPath(resource.fsPath);
      const range = selection && ('startLineNumber' in selection ? selection : { startLineNumber: selection.lineNumber, startColumn: selection.column, endLineNumber: selection.lineNumber, endColumn: selection.column });
      void openFile(path, { position: range ? { line: range.startLineNumber, column: range.startColumn, length: range.endLineNumber === range.startLineNumber ? Math.max(0, range.endColumn - range.startColumn) : 0 } : undefined });
      return true;
    },
  });
}

function followSaves(): void {
  useDocs.subscribe((state, previous) => {
    for (const doc of Object.values(state.docs)) {
      if (!previous.docs[doc.path]?.dirty || doc.dirty) continue;
      const model = modelOf(doc.path);
      if (model) clients.forEach((client) => client.saved(model));
    }
  });
}

function followSettings(): void {
  const initial = useSettings.getState().sources;
  let last = '';
  let release = () => undefined as void;
  configSent = new Promise<void>((resolve) => {
    release = resolve;
    window.setTimeout(resolve, CONFIG_WAIT_MS);
  });
  const send = () => {
    const { sources } = useSettings.getState();
    if (sources === initial) return;
    const json = mergedSettingsJson(sources);
    if (json === last) return;
    last = json;
    void lspSetConfiguration(json)
      .then(release)
      .catch((error: unknown) => console.error('send language server settings', error));
  };
  useSettings.subscribe(send);
  send();
}

/** Attaches to Monaco once an editor model exists, so the shell does not pay for it before. */
function attachWhenModelsExist(): void {
  let attached = false;
  const check = () => {
    if (attached || !Object.values(useDocs.getState().docs).some((doc) => doc.status === 'ready' && doc.kind === 'text')) return;
    attached = true;
    void startMonaco().then((api) => {
      monaco = api;
      startProblems(api);
      followModels(api);
      Object.values(useLsp.getState().servers).forEach((status) => status.state === 'running' && ensureClient(status));
    });
  };
  useDocs.subscribe(check);
  check();
}

export async function requestDocumentSymbols(path: string): Promise<OutlineSymbol[] | null> {
  const model = modelOf(path);
  if (!model) return null;
  for (const client of clients.values()) {
    const result = await client.documentSymbols(model);
    if (result && result.length > 0) return result.map(symbolFromMonaco);
  }
  return null;
}

/** Starts the language client machinery for this window. Call once. */
export function startLsp(): void {
  if (started || popoutParams() || !isDesktop()) return;
  started = true;
  setLspSymbolProvider(requestDocumentSymbols);
  serversLoaded = lspServers()
    .then(setServers)
    .catch((error: unknown) => console.error('list language servers', error));
  followSettings();
  followSaves();
  attachWhenModelsExist();
  onEvent(EVENTS.lspMessage, (event: LspMessageData) => messageListeners.forEach((listener) => listener(event)));
  onEvent(EVENTS.lspStatus, onStatus);
  onEvent(EVENTS.lspProgress, setProgress);
}

