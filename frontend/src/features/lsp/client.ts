import type { CancellationToken, editor, IDisposable, languages } from '@codingame/monaco-vscode-editor-api';
import type * as lsp from 'vscode-languageserver-types';
import type { MonacoApi } from '../editor/loadMonaco';
import { applyWorkspaceEdit } from './bridge';
import { Converter } from './convert';
import { Connection, REQUEST_CANCELLED, ResponseError } from './jsonrpc';
import { FEATURES, isEnabled, type Capabilities, type CapabilityKey, type FeatureContext } from './providers';
import { createTransport, type Transport, type TransportIO } from './transport';
import { fsPathFromLspUri, pathKey } from './uri';

type TextDocumentSync = number | { change?: number; save?: boolean | { includeText?: boolean } };

type ServerCapabilities = Capabilities & { textDocumentSync?: TextDocumentSync };

const SYNC_INCREMENTAL = 2;

interface MessageParams {
  type: number;
  message: string;
}

export type NoticeKind = 'error' | 'warning' | 'info';

export interface ClientOptions {
  monaco: MonacoApi;
  io: TransportIO;
  id: string;
  name: string;
  generation: number;
  languages: readonly string[];
  folderUri: string | null;
  folderName: string;
  /** Appends a line to the server's output channel. */
  log: (text: string) => void;
  /** A message the server wants the user to see. */
  notice: (kind: NoticeKind, message: string) => void;
}

interface OpenDocument {
  model: editor.ITextModel;
  uri: string;
  listener: IDisposable;
}

const CLIENT_CAPABILITIES = {
  general: { positionEncodings: ['utf-16'] },
  workspace: {
    applyEdit: true,
    workspaceEdit: { documentChanges: true },
    configuration: true,
    workspaceFolders: true,
    didChangeConfiguration: { dynamicRegistration: false },
  },
  window: { workDoneProgress: true, showMessage: { messageActionItem: { additionalPropertiesSupport: false } } },
  textDocument: {
    synchronization: { dynamicRegistration: false, didSave: true },
    completion: {
      completionItem: {
        snippetSupport: true,
        commitCharactersSupport: true,
        documentationFormat: ['markdown', 'plaintext'],
        deprecatedSupport: true,
        preselectSupport: true,
        insertReplaceSupport: true,
        tagSupport: { valueSet: [1] },
        labelDetailsSupport: true,
        resolveSupport: { properties: ['documentation', 'detail', 'additionalTextEdits'] },
        insertTextModeSupport: { valueSet: [1, 2] },
      },
      completionList: { itemDefaults: ['commitCharacters', 'editRange', 'insertTextFormat', 'insertTextMode', 'data'] },
      contextSupport: true,
    },
    hover: { contentFormat: ['markdown', 'plaintext'] },
    signatureHelp: {
      signatureInformation: {
        documentationFormat: ['markdown', 'plaintext'],
        parameterInformation: { labelOffsetSupport: true },
        activeParameterSupport: true,
      },
      contextSupport: true,
    },
    definition: { linkSupport: true },
    declaration: { linkSupport: true },
    typeDefinition: { linkSupport: true },
    implementation: { linkSupport: true },
    references: {},
    documentHighlight: {},
    documentSymbol: { hierarchicalDocumentSymbolSupport: true, symbolKind: { valueSet: Array.from({ length: 26 }, (_, i) => i + 1) }, tagSupport: { valueSet: [1] } },
    codeAction: {
      codeActionLiteralSupport: { codeActionKind: { valueSet: ['', 'quickfix', 'refactor', 'refactor.extract', 'refactor.inline', 'refactor.rewrite', 'source', 'source.organizeImports', 'source.fixAll'] } },
      isPreferredSupport: true,
      disabledSupport: true,
      dataSupport: true,
      resolveSupport: { properties: ['edit'] },
    },
    formatting: {},
    rangeFormatting: {},
    rename: { prepareSupport: true, prepareSupportDefaultBehavior: 1 },
    publishDiagnostics: { relatedInformation: true, tagSupport: { valueSet: [1, 2] }, codeDescriptionSupport: true, dataSupport: true },
  },
};

/** One language server process seen from the editor: document sync, diagnostics and the Monaco providers. */
export class LspClient {
  readonly id: string;
  readonly generation: number;
  readonly convert: Converter;
  private readonly monaco: MonacoApi;
  private readonly transport: Transport;
  private readonly connection: Connection;
  private readonly documents = new Map<string, OpenDocument>();
  private readonly diagnosticsByPath = new Map<string, lsp.Diagnostic[]>();
  private readonly features = new Map<CapabilityKey, IDisposable>();
  private readonly dynamic = new Map<string, CapabilityKey>();
  private readonly subscriptions: IDisposable[] = [];
  private caps: ServerCapabilities = {};
  private disposed = false;

  constructor(private readonly options: ClientOptions) {
    this.id = options.id;
    this.generation = options.generation;
    this.monaco = options.monaco;
    this.convert = new Converter(options.monaco);
    this.transport = createTransport(options.id, options.generation, options.io, (error) => options.log(`[Error] send failed: ${String(error)}`));
    this.connection = this.transport.connection;
    this.registerHandlers();
  }

  private get owner(): string {
    return `lsp:${this.id}`;
  }

  /** Runs the initialize handshake, then starts following the open models. */
  async start(): Promise<void> {
    const result = await this.connection.request<{ capabilities: ServerCapabilities }>('initialize', {
      processId: null,
      clientInfo: { name: 'Zen Editor' },
      locale: 'en',
      rootUri: this.options.folderUri,
      workspaceFolders: this.options.folderUri ? [{ uri: this.options.folderUri, name: this.options.folderName }] : null,
      capabilities: CLIENT_CAPABILITIES,
      trace: 'off',
    });
    if (this.disposed) return;
    this.caps = result.capabilities ?? {};
    this.connection.notify('initialized', {});
    this.syncFeatures();
    this.monaco.editor.getModels().forEach((model) => this.attach(model));
    this.subscriptions.push(
      this.monaco.editor.onDidCreateModel((model) => this.attach(model)),
      this.monaco.editor.onWillDisposeModel((model) => this.detach(model)),
    );
  }

  /** Tells the server that the file was written. */
  saved(model: editor.ITextModel): void {
    const document = this.documents.get(model.uri.toString());
    if (!document) return;
    const sync = this.caps.textDocumentSync;
    const save = typeof sync === 'object' ? sync.save : undefined;
    if (!save) return;
    this.connection.notify('textDocument/didSave', { textDocument: { uri: document.uri }, text: typeof save === 'object' && save.includeText ? model.getValue() : undefined });
  }

  async executeCommand(command: string, args: unknown[] | undefined): Promise<void> {
    try {
      await this.connection.request('workspace/executeCommand', { command, arguments: args });
    } catch (error) {
      this.options.notice('error', `${command}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.subscriptions.forEach((subscription) => subscription.dispose());
    this.features.forEach((feature) => feature.dispose());
    this.features.clear();
    for (const { model, listener } of this.documents.values()) {
      listener.dispose();
      this.monaco.editor.setModelMarkers(model, this.owner, []);
    }
    this.documents.clear();
    this.diagnosticsByPath.clear();
    this.transport.dispose();
  }

  private isOpen = (model: editor.ITextModel): boolean => this.documents.has(model.uri.toString());

  async documentSymbols(model: editor.ITextModel): Promise<languages.DocumentSymbol[] | undefined> {
    if (this.disposed || !this.isOpen(model) || !isEnabled(this.caps.documentSymbolProvider)) return undefined;
    const result = await this.request<(lsp.DocumentSymbol | lsp.SymbolInformation)[] | null>('textDocument/documentSymbol', {
      textDocument: { uri: this.convert.modelUri(model) },
    });
    return result ? this.convert.documentSymbols(result) : undefined;
  }

  private request = async <T>(method: string, params: unknown, token?: CancellationToken): Promise<T | undefined> => {
    try {
      return await this.connection.request<T>(method, params, token);
    } catch (error) {
      if (!(error instanceof ResponseError && error.code === REQUEST_CANCELLED)) this.options.log(`[Error] ${method}: ${error instanceof Error ? error.message : String(error)}`);
      return undefined;
    }
  };

  private context(): FeatureContext {
    return {
      clientId: this.id,
      clientName: this.options.name,
      languages: this.options.languages,
      monaco: this.monaco,
      convert: this.convert,
      caps: this.caps,
      isOpen: this.isOpen,
      request: this.request,
      requestStrict: (method, params, token) => this.connection.request(method, params, token),
      diagnostics: (model) => this.diagnosticsByPath.get(this.diagnosticKey(this.convert.modelUri(model))) ?? [],
    };
  }

  private syncFeatures(): void {
    for (const feature of FEATURES) {
      const present = this.features.has(feature.capability);
      const wanted = isEnabled(this.caps[feature.capability]);
      if (wanted && !present) this.features.set(feature.capability, feature.register(this.context()));
      else if (!wanted && present) {
        this.features.get(feature.capability)?.dispose();
        this.features.delete(feature.capability);
      }
    }
  }

  private wants(model: editor.ITextModel): boolean {
    return model.uri.scheme === 'file' && this.options.languages.includes(model.getLanguageId());
  }

  private attach(model: editor.ITextModel): void {
    const key = model.uri.toString();
    const languageListener = model.onDidChangeLanguage(() => {
      if (this.wants(model)) this.open(model);
      else this.close(model);
    });
    this.subscriptions.push(languageListener);
    if (this.wants(model) && !this.documents.has(key)) this.open(model);
  }

  private detach(model: editor.ITextModel): void {
    this.close(model);
  }

  private open(model: editor.ITextModel): void {
    const key = model.uri.toString();
    if (this.documents.has(key) || this.disposed) return;
    const uri = this.convert.modelUri(model);
    const listener = model.onDidChangeContent((event) => this.changed(model, uri, event));
    this.documents.set(key, { model, uri, listener });
    this.connection.notify('textDocument/didOpen', { textDocument: { uri, languageId: model.getLanguageId(), version: model.getVersionId(), text: model.getValue() } });
    const pending = this.diagnosticsByPath.get(this.diagnosticKey(uri));
    if (pending) this.showDiagnostics(model, pending);
  }

  private close(model: editor.ITextModel): void {
    const key = model.uri.toString();
    const document = this.documents.get(key);
    if (!document) return;
    document.listener.dispose();
    this.documents.delete(key);
    this.monaco.editor.setModelMarkers(model, this.owner, []);
    this.diagnosticsByPath.delete(this.diagnosticKey(document.uri));
    this.connection.notify('textDocument/didClose', { textDocument: { uri: document.uri } });
  }

  private changed(model: editor.ITextModel, uri: string, event: editor.IModelContentChangedEvent): void {
    const sync = this.caps.textDocumentSync;
    const kind = typeof sync === 'number' ? sync : (sync?.change ?? 0);
    if (kind === 0) return;
    const contentChanges =
      kind === SYNC_INCREMENTAL
        ? event.changes.map((change) => ({ range: this.convert.toLspRange(change.range), rangeLength: change.rangeLength, text: change.text }))
        : [{ text: model.getValue() }];
    this.connection.notify('textDocument/didChange', { textDocument: { uri, version: model.getVersionId() }, contentChanges });
  }

  private diagnosticKey(uri: string): string {
    return pathKey(fsPathFromLspUri(uri) ?? uri);
  }

  private showDiagnostics(model: editor.ITextModel, list: lsp.Diagnostic[]): void {
    this.monaco.editor.setModelMarkers(
      model,
      this.owner,
      list.map((diagnostic) => this.convert.marker(diagnostic)),
    );
  }

  private registerHandlers(): void {
    const { connection, options } = this;
    connection.onNotification('textDocument/publishDiagnostics', (params) => {
      const { uri, diagnostics } = params as { uri: string; diagnostics: lsp.Diagnostic[] };
      const key = this.diagnosticKey(uri);
      this.diagnosticsByPath.set(key, diagnostics);
      const model = this.monaco.editor.getModel(this.convert.fromUri(uri));
      if (model && this.documents.has(model.uri.toString())) this.showDiagnostics(model, diagnostics);
    });
    connection.onNotification('window/logMessage', (params) => {
      const { type, message } = params as MessageParams;
      options.log(`[${['', 'Error', 'Warning', 'Info', 'Log'][type] ?? 'Log'}] ${message}`);
    });
    connection.onNotification('window/showMessage', (params) => {
      const { type, message } = params as MessageParams;
      options.log(`[${['', 'Error', 'Warning', 'Info', 'Log'][type] ?? 'Info'}] ${message}`);
      options.notice(type === 1 ? 'error' : type === 2 ? 'warning' : 'info', message);
    });
    connection.onRequest('window/showMessageRequest', (params) => {
      const { type, message } = params as MessageParams;
      options.log(`[${['', 'Error', 'Warning', 'Info', 'Log'][type] ?? 'Info'}] ${message}`);
      options.notice(type === 1 ? 'error' : type === 2 ? 'warning' : 'info', message);
      return null;
    });
    connection.onRequest('window/workDoneProgress/create', () => null);
    connection.onRequest('workspace/applyEdit', async (params) => {
      const { edit } = params as { edit: lsp.WorkspaceEdit };
      return { applied: await applyWorkspaceEdit(this.monaco, this.convert, edit) };
    });
    connection.onRequest('workspace/workspaceFolders', () => (options.folderUri ? [{ uri: options.folderUri, name: options.folderName }] : null));
    connection.onRequest('client/registerCapability', (params) => {
      for (const registration of (params as { registrations: { id: string; method: string; registerOptions?: unknown }[] }).registrations) {
        const feature = FEATURES.find((candidate) => candidate.methods.includes(registration.method));
        if (!feature) continue;
        this.dynamic.set(registration.id, feature.capability);
        (this.caps as Record<string, unknown>)[feature.capability] = registration.registerOptions ?? true;
      }
      this.syncFeatures();
      return null;
    });
    connection.onRequest('client/unregisterCapability', (params) => {
      for (const { id } of (params as { unregisterations: { id: string }[] }).unregisterations) {
        const capability = this.dynamic.get(id);
        if (!capability) continue;
        this.dynamic.delete(id);
        delete this.caps[capability];
      }
      this.syncFeatures();
      return null;
    });
  }
}
