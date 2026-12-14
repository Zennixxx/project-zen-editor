import type { editor, IDisposable, IRange, languages, CancellationToken } from '@codingame/monaco-vscode-editor-api';
import type * as lsp from 'vscode-languageserver-types';
import type { MonacoApi } from '../editor/loadMonaco';
import { ensureModels } from './bridge';
import type { Converter } from './convert';

/** The slice of the server capabilities that the client acts on. Each value is `true` or an options object. */
export interface Capabilities {
  completionProvider?: { triggerCharacters?: string[]; allCommitCharacters?: string[]; resolveProvider?: boolean };
  hoverProvider?: unknown;
  signatureHelpProvider?: { triggerCharacters?: string[]; retriggerCharacters?: string[] };
  definitionProvider?: unknown;
  declarationProvider?: unknown;
  typeDefinitionProvider?: unknown;
  implementationProvider?: unknown;
  referencesProvider?: unknown;
  documentHighlightProvider?: unknown;
  documentSymbolProvider?: unknown;
  codeActionProvider?: { codeActionKinds?: string[]; resolveProvider?: boolean } | boolean;
  documentFormattingProvider?: unknown;
  documentRangeFormattingProvider?: unknown;
  renameProvider?: { prepareProvider?: boolean } | boolean;
}

export type CapabilityKey = keyof Capabilities;

export interface FeatureContext {
  clientId: string;
  clientName: string;
  languages: readonly string[];
  monaco: MonacoApi;
  convert: Converter;
  caps: Capabilities;
  isOpen: (model: editor.ITextModel) => boolean;
  /** Resolves to undefined when the request failed or was cancelled. */
  request: <T>(method: string, params: unknown, token?: CancellationToken) => Promise<T | undefined>;
  /** Rejects with the server's error. */
  requestStrict: <T>(method: string, params: unknown, token?: CancellationToken) => Promise<T>;
  diagnostics: (model: editor.ITextModel) => lsp.Diagnostic[];
}

export const isEnabled = (value: unknown): boolean => value !== undefined && value !== null && value !== false;
const options = <T extends object>(value: unknown): T => (typeof value === 'object' && value !== null ? (value as T) : ({} as T));

const selector = (ctx: FeatureContext): languages.LanguageSelector => ctx.languages.map((language) => ({ language, scheme: 'file' }));

const textDocument = (ctx: FeatureContext, model: editor.ITextModel): lsp.TextDocumentIdentifier => ({ uri: ctx.convert.modelUri(model) });

const positionParams = (ctx: FeatureContext, model: editor.ITextModel, position: { lineNumber: number; column: number }) => ({
  textDocument: textDocument(ctx, model),
  position: ctx.convert.toPosition(position),
});

const intersects = (a: IRange, b: IRange): boolean => {
  const before = (x: IRange, y: IRange) => x.endLineNumber < y.startLineNumber || (x.endLineNumber === y.startLineNumber && x.endColumn < y.startColumn);
  return !before(a, b) && !before(b, a);
};

function completionProvider(ctx: FeatureContext): IDisposable {
  const { monaco, convert } = ctx;
  const settings = options<NonNullable<Capabilities['completionProvider']>>(ctx.caps.completionProvider);
  const originals = new WeakMap<languages.CompletionItem, lsp.CompletionItem>();
  const { CompletionItemInsertTextRule, CompletionItemTag } = monaco.languages;

  const rangeOf = (edit: lsp.TextEdit | lsp.InsertReplaceEdit | lsp.Range | { insert: lsp.Range; replace: lsp.Range }): IRange | languages.CompletionItemRanges => {
    if ('start' in edit) return convert.fromRange(edit);
    if ('range' in edit) return convert.fromRange(edit.range);
    return { insert: convert.fromRange(edit.insert), replace: convert.fromRange(edit.replace) };
  };

  return monaco.languages.registerCompletionItemProvider(selector(ctx), {
    triggerCharacters: settings.triggerCharacters,
    async provideCompletionItems(model, position, context, token) {
      if (!ctx.isOpen(model)) return undefined;
      const result = await ctx.request<lsp.CompletionItem[] | lsp.CompletionList | null>(
        'textDocument/completion',
        { ...positionParams(ctx, model, position), context: { triggerKind: context.triggerKind + 1, triggerCharacter: context.triggerCharacter } },
        token,
      );
      if (!result) return undefined;
      const list = Array.isArray(result) ? { items: result, isIncomplete: false, itemDefaults: undefined } : result;
      const defaults = list.itemDefaults;
      const word = model.getWordUntilPosition(position);
      const wordRange: IRange = { startLineNumber: position.lineNumber, startColumn: word.startColumn, endLineNumber: position.lineNumber, endColumn: position.column };

      const suggestions = list.items.map((item): languages.CompletionItem => {
        let range: IRange | languages.CompletionItemRanges = wordRange;
        let text = item.insertText ?? item.label;
        if (item.textEdit) {
          range = rangeOf(item.textEdit);
          text = item.textEdit.newText;
        } else if (defaults?.editRange) {
          range = rangeOf(defaults.editRange);
          text = item.textEditText ?? text;
        }
        const insert = 'insert' in range ? range.insert : range;
        if (insert.startLineNumber !== insert.endLineNumber || insert.startLineNumber !== position.lineNumber || position.column < insert.startColumn || position.column > insert.endColumn) range = wordRange;

        const snippet = (item.insertTextFormat ?? defaults?.insertTextFormat) === 2;
        const keepWhitespace = (item.insertTextMode ?? defaults?.insertTextMode) === 1;
        const suggestion: languages.CompletionItem = {
          label: item.labelDetails ? { label: item.label, detail: item.labelDetails.detail, description: item.labelDetails.description } : item.label,
          kind: convert.completionKind(item.kind),
          detail: item.detail,
          documentation: convert.documentation(item.documentation),
          sortText: item.sortText,
          filterText: item.filterText,
          preselect: item.preselect,
          insertText: text,
          insertTextRules: (snippet ? CompletionItemInsertTextRule.InsertAsSnippet : 0) | (keepWhitespace ? CompletionItemInsertTextRule.KeepWhitespace : 0) || undefined,
          range,
          commitCharacters: item.commitCharacters ?? defaults?.commitCharacters ?? settings.allCommitCharacters,
          tags: item.tags?.includes(1) || item.deprecated ? [CompletionItemTag.Deprecated] : undefined,
          additionalTextEdits: item.additionalTextEdits?.map((edit) => convert.textEdit(edit)),
          command: convert.command(item.command, ctx.clientId),
        };
        originals.set(suggestion, { ...item, data: item.data ?? defaults?.data });
        return suggestion;
      });
      return { suggestions, incomplete: list.isIncomplete };
    },
    resolveCompletionItem: settings.resolveProvider
      ? async (item, token) => {
          const original = originals.get(item);
          const resolved = original && (await ctx.request<lsp.CompletionItem | null>('completionItem/resolve', original, token));
          if (!resolved) return item;
          return {
            ...item,
            detail: resolved.detail ?? item.detail,
            documentation: convert.documentation(resolved.documentation) ?? item.documentation,
            additionalTextEdits: resolved.additionalTextEdits?.map((edit) => convert.textEdit(edit)) ?? item.additionalTextEdits,
          };
        }
      : undefined,
  });
}

function hoverProvider(ctx: FeatureContext): IDisposable {
  return ctx.monaco.languages.registerHoverProvider(selector(ctx), {
    async provideHover(model, position, token) {
      if (!ctx.isOpen(model)) return undefined;
      const hover = await ctx.request<lsp.Hover | null>('textDocument/hover', positionParams(ctx, model, position), token);
      const contents = hover ? ctx.convert.markdown(hover.contents) : [];
      return contents.length > 0 ? { range: hover?.range && ctx.convert.fromRange(hover.range), contents } : undefined;
    },
  });
}

function signatureHelpProvider(ctx: FeatureContext): IDisposable {
  const settings = options<NonNullable<Capabilities['signatureHelpProvider']>>(ctx.caps.signatureHelpProvider);
  return ctx.monaco.languages.registerSignatureHelpProvider(selector(ctx), {
    signatureHelpTriggerCharacters: settings.triggerCharacters,
    signatureHelpRetriggerCharacters: settings.retriggerCharacters,
    async provideSignatureHelp(model, position, token, context) {
      if (!ctx.isOpen(model)) return undefined;
      const help = await ctx.request<lsp.SignatureHelp | null>(
        'textDocument/signatureHelp',
        { ...positionParams(ctx, model, position), context: { triggerKind: context.triggerKind, triggerCharacter: context.triggerCharacter, isRetrigger: context.isRetrigger } },
        token,
      );
      if (!help || help.signatures.length === 0) return undefined;
      const signatures = help.signatures.map(
        (signature): languages.SignatureInformation => ({
          label: signature.label,
          documentation: ctx.convert.documentation(signature.documentation),
          activeParameter: signature.activeParameter ?? undefined,
          parameters: (signature.parameters ?? []).map((parameter) => ({ label: parameter.label, documentation: ctx.convert.documentation(parameter.documentation) })),
        }),
      );
      const activeSignature = help.activeSignature ?? 0;
      return { value: { signatures, activeSignature, activeParameter: help.activeParameter ?? signatures[activeSignature]?.activeParameter ?? 0 }, dispose: () => undefined };
    },
  });
}

type LocationResult = lsp.Location | lsp.Location[] | lsp.LocationLink[] | null;

function locationProvider(method: string, register: 'Definition' | 'Declaration' | 'TypeDefinition' | 'Implementation') {
  return (ctx: FeatureContext): IDisposable => {
    const provider = {
      async [`provide${register}`](model: editor.ITextModel, position: { lineNumber: number; column: number }, token: CancellationToken) {
        if (!ctx.isOpen(model)) return undefined;
        const result = await ctx.request<LocationResult>(method, positionParams(ctx, model, position), token);
        if (!result) return undefined;
        const list = Array.isArray(result) ? result : [result];
        await ensureModels(list.map((item) => ('targetUri' in item ? item.targetUri : item.uri)));
        return ctx.convert.locations(result);
      },
    };
    const { languages: api } = ctx.monaco;
    const sel = selector(ctx);
    switch (register) {
      case 'Definition':
        return api.registerDefinitionProvider(sel, provider as unknown as languages.DefinitionProvider);
      case 'Declaration':
        return api.registerDeclarationProvider(sel, provider as unknown as languages.DeclarationProvider);
      case 'TypeDefinition':
        return api.registerTypeDefinitionProvider(sel, provider as unknown as languages.TypeDefinitionProvider);
      case 'Implementation':
        return api.registerImplementationProvider(sel, provider as unknown as languages.ImplementationProvider);
    }
  };
}

function referencesProvider(ctx: FeatureContext): IDisposable {
  return ctx.monaco.languages.registerReferenceProvider(selector(ctx), {
    async provideReferences(model, position, context, token) {
      if (!ctx.isOpen(model)) return undefined;
      const result = await ctx.request<lsp.Location[] | null>(
        'textDocument/references',
        { ...positionParams(ctx, model, position), context: { includeDeclaration: context.includeDeclaration } },
        token,
      );
      if (!result) return undefined;
      await ensureModels(result.map((item) => item.uri));
      return result.map((item) => ctx.convert.location(item));
    },
  });
}

function documentHighlightProvider(ctx: FeatureContext): IDisposable {
  return ctx.monaco.languages.registerDocumentHighlightProvider(selector(ctx), {
    async provideDocumentHighlights(model, position, token) {
      if (!ctx.isOpen(model)) return undefined;
      const result = await ctx.request<lsp.DocumentHighlight[] | null>('textDocument/documentHighlight', positionParams(ctx, model, position), token);
      return result?.map((item) => ({ range: ctx.convert.fromRange(item.range), kind: (item.kind ?? 1) - 1 }) as languages.DocumentHighlight);
    },
  });
}

function documentSymbolProvider(ctx: FeatureContext): IDisposable {
  return ctx.monaco.languages.registerDocumentSymbolProvider(selector(ctx), {
    displayName: ctx.clientName,
    async provideDocumentSymbols(model, token) {
      if (!ctx.isOpen(model)) return undefined;
      const result = await ctx.request<(lsp.DocumentSymbol | lsp.SymbolInformation)[] | null>('textDocument/documentSymbol', { textDocument: textDocument(ctx, model) }, token);
      return result ? ctx.convert.documentSymbols(result) : undefined;
    },
  });
}

const formattingOptions = (options: languages.FormattingOptions): lsp.FormattingOptions => ({ tabSize: options.tabSize, insertSpaces: options.insertSpaces });

function formattingProvider(ctx: FeatureContext): IDisposable {
  return ctx.monaco.languages.registerDocumentFormattingEditProvider(selector(ctx), {
    displayName: ctx.clientName,
    async provideDocumentFormattingEdits(model, options, token) {
      if (!ctx.isOpen(model)) return undefined;
      const edits = await ctx.request<lsp.TextEdit[] | null>('textDocument/formatting', { textDocument: textDocument(ctx, model), options: formattingOptions(options) }, token);
      return edits?.map((edit) => ctx.convert.textEdit(edit));
    },
  });
}

function rangeFormattingProvider(ctx: FeatureContext): IDisposable {
  return ctx.monaco.languages.registerDocumentRangeFormattingEditProvider(selector(ctx), {
    displayName: ctx.clientName,
    async provideDocumentRangeFormattingEdits(model, range, options, token) {
      if (!ctx.isOpen(model)) return undefined;
      const edits = await ctx.request<lsp.TextEdit[] | null>(
        'textDocument/rangeFormatting',
        { textDocument: textDocument(ctx, model), range: ctx.convert.toLspRange(range), options: formattingOptions(options) },
        token,
      );
      return edits?.map((edit) => ctx.convert.textEdit(edit));
    },
  });
}

function renameProvider(ctx: FeatureContext): IDisposable {
  const prepare = typeof ctx.caps.renameProvider === 'object' && ctx.caps.renameProvider.prepareProvider === true;
  const provider: languages.RenameProvider = {
    async provideRenameEdits(model, position, newName, token) {
      try {
        const edit = await ctx.requestStrict<lsp.WorkspaceEdit | null>('textDocument/rename', { ...positionParams(ctx, model, position), newName }, token);
        await ensureModels(ctx.convert.editedUris(edit));
        return ctx.convert.workspaceEdit(edit);
      } catch (error) {
        return { edits: [], rejectReason: error instanceof Error ? error.message : String(error) };
      }
    },
  };
  if (prepare) {
    provider.resolveRenameLocation = async (model, position, token) => {
      const fallback = model.getWordAtPosition(position);
      const wordRange: IRange = fallback
        ? { startLineNumber: position.lineNumber, startColumn: fallback.startColumn, endLineNumber: position.lineNumber, endColumn: fallback.endColumn }
        : { startLineNumber: position.lineNumber, startColumn: position.column, endLineNumber: position.lineNumber, endColumn: position.column };
      try {
        const result = await ctx.requestStrict<lsp.Range | { range: lsp.Range; placeholder: string } | { defaultBehavior: boolean } | null>(
          'textDocument/prepareRename',
          positionParams(ctx, model, position),
          token,
        );
        if (!result) return { range: wordRange, text: fallback?.word ?? '', rejectReason: "The element can't be renamed." };
        if ('defaultBehavior' in result) return { range: wordRange, text: fallback?.word ?? '' };
        if ('placeholder' in result) return { range: ctx.convert.fromRange(result.range), text: result.placeholder };
        const range = ctx.convert.fromRange(result);
        return { range, text: model.getValueInRange(range) };
      } catch (error) {
        return { range: wordRange, text: fallback?.word ?? '', rejectReason: error instanceof Error ? error.message : String(error) };
      }
    };
  }
  return ctx.monaco.languages.registerRenameProvider(selector(ctx), provider);
}

function codeActionProvider(ctx: FeatureContext): IDisposable {
  const settings = options<{ codeActionKinds?: string[]; resolveProvider?: boolean }>(ctx.caps.codeActionProvider);
  const originals = new WeakMap<languages.CodeAction, lsp.CodeAction>();
  const { convert } = ctx;

  const toAction = (item: lsp.Command | lsp.CodeAction): languages.CodeAction => {
    if (typeof item.command === 'string') {
      const command = item as lsp.Command;
      return { title: command.title, command: convert.command(command, ctx.clientId) };
    }
    const action = item as lsp.CodeAction;
    const result: languages.CodeAction = {
      title: action.title,
      kind: action.kind,
      isPreferred: action.isPreferred,
      disabled: action.disabled?.reason,
      edit: action.edit ? convert.workspaceEdit(action.edit) : undefined,
      command: convert.command(action.command, ctx.clientId),
      diagnostics: action.diagnostics?.map((diagnostic) => convert.marker(diagnostic)),
    };
    originals.set(result, action);
    return result;
  };

  return ctx.monaco.languages.registerCodeActionProvider(
    selector(ctx),
    {
      async provideCodeActions(model, range, context, token) {
        if (!ctx.isOpen(model)) return undefined;
        const diagnostics = ctx.diagnostics(model).filter((diagnostic) => intersects(convert.fromRange(diagnostic.range), range));
        const list = await ctx.request<(lsp.Command | lsp.CodeAction)[] | null>(
          'textDocument/codeAction',
          {
            textDocument: textDocument(ctx, model),
            range: convert.toLspRange(range),
            context: { diagnostics, only: context.only ? [context.only] : undefined, triggerKind: context.trigger },
          },
          token,
        );
        return list ? { actions: list.map(toAction), dispose: () => undefined } : undefined;
      },
      resolveCodeAction: settings.resolveProvider
        ? async (codeAction, token) => {
            const original = originals.get(codeAction);
            if (!original || codeAction.edit) return codeAction;
            const resolved = await ctx.request<lsp.CodeAction | null>('codeAction/resolve', original, token);
            if (!resolved?.edit) return codeAction;
            await ensureModels(convert.editedUris(resolved.edit));
            return { ...codeAction, edit: convert.workspaceEdit(resolved.edit), command: convert.command(resolved.command, ctx.clientId) ?? codeAction.command };
          }
        : undefined,
    },
    settings.codeActionKinds ? { providedCodeActionKinds: settings.codeActionKinds } : undefined,
  );
}

export interface Feature {
  capability: CapabilityKey;
  /** LSP methods whose dynamic registration turns the capability on. */
  methods: string[];
  register: (ctx: FeatureContext) => IDisposable;
}

export const FEATURES: Feature[] = [
  { capability: 'completionProvider', methods: ['textDocument/completion'], register: completionProvider },
  { capability: 'hoverProvider', methods: ['textDocument/hover'], register: hoverProvider },
  { capability: 'signatureHelpProvider', methods: ['textDocument/signatureHelp'], register: signatureHelpProvider },
  { capability: 'definitionProvider', methods: ['textDocument/definition'], register: locationProvider('textDocument/definition', 'Definition') },
  { capability: 'declarationProvider', methods: ['textDocument/declaration'], register: locationProvider('textDocument/declaration', 'Declaration') },
  { capability: 'typeDefinitionProvider', methods: ['textDocument/typeDefinition'], register: locationProvider('textDocument/typeDefinition', 'TypeDefinition') },
  { capability: 'implementationProvider', methods: ['textDocument/implementation'], register: locationProvider('textDocument/implementation', 'Implementation') },
  { capability: 'referencesProvider', methods: ['textDocument/references'], register: referencesProvider },
  { capability: 'documentHighlightProvider', methods: ['textDocument/documentHighlight'], register: documentHighlightProvider },
  { capability: 'documentSymbolProvider', methods: ['textDocument/documentSymbol'], register: documentSymbolProvider },
  { capability: 'codeActionProvider', methods: ['textDocument/codeAction'], register: codeActionProvider },
  { capability: 'documentFormattingProvider', methods: ['textDocument/formatting'], register: formattingProvider },
  { capability: 'documentRangeFormattingProvider', methods: ['textDocument/rangeFormatting'], register: rangeFormattingProvider },
  { capability: 'renameProvider', methods: ['textDocument/rename'], register: renameProvider },
];

