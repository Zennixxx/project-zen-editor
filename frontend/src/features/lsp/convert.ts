import type { editor, IMarkdownString, IPosition, IRange, languages, Uri } from '@codingame/monaco-vscode-editor-api';
import type * as lsp from 'vscode-languageserver-types';
import type { MonacoApi } from '../editor/loadMonaco';
import { fsPathFromLspUri, lspUriFromUriPath } from './uri';

/** The id of the Monaco command that runs a server command; arguments are `[clientId, command, args]`. */
export const EXECUTE_COMMAND = 'zen.lsp.executeCommand';

const COMPLETION_KINDS: Record<number, keyof typeof languages.CompletionItemKind> = {
  1: 'Text',
  2: 'Method',
  3: 'Function',
  4: 'Constructor',
  5: 'Field',
  6: 'Variable',
  7: 'Class',
  8: 'Interface',
  9: 'Module',
  10: 'Property',
  11: 'Unit',
  12: 'Value',
  13: 'Enum',
  14: 'Keyword',
  15: 'Snippet',
  16: 'Color',
  17: 'File',
  18: 'Reference',
  19: 'Folder',
  20: 'EnumMember',
  21: 'Constant',
  22: 'Struct',
  23: 'Event',
  24: 'Operator',
  25: 'TypeParameter',
};

type Positioned = { lineNumber: number; column: number };

/** LSP values on one side, Monaco on the other. Both count lines from different bases and Monaco's columns are 1-based. */
export class Converter {
  constructor(private readonly monaco: MonacoApi) {}

  toPosition(position: Positioned): lsp.Position {
    return { line: position.lineNumber - 1, character: position.column - 1 };
  }

  toLspRange(range: IRange): lsp.Range {
    return { start: { line: range.startLineNumber - 1, character: range.startColumn - 1 }, end: { line: range.endLineNumber - 1, character: range.endColumn - 1 } };
  }

  fromRange(range: lsp.Range): IRange {
    return { startLineNumber: range.start.line + 1, startColumn: range.start.character + 1, endLineNumber: range.end.line + 1, endColumn: range.end.character + 1 };
  }

  /** The URI a server knows a model by. */
  modelUri(model: editor.ITextModel): string {
    return lspUriFromUriPath(model.uri.path);
  }

  fromUri(uri: string): Uri {
    const path = fsPathFromLspUri(uri);
    return path === null ? this.monaco.Uri.parse(uri) : this.monaco.Uri.file(path);
  }

  markdown(value: string | lsp.MarkupContent | lsp.MarkedString | lsp.MarkedString[] | undefined | null): IMarkdownString[] {
    if (value === undefined || value === null) return [];
    if (Array.isArray(value)) return value.flatMap((item) => this.markdown(item));
    if (typeof value === 'string') return value ? [{ value }] : [];
    if ('kind' in value) return value.value ? [{ value: value.kind === 'plaintext' ? escapeMarkdown(value.value) : value.value }] : [];
    return [{ value: `\`\`\`${value.language}\n${value.value}\n\`\`\`` }];
  }

  documentation(value: string | lsp.MarkupContent | undefined): string | IMarkdownString | undefined {
    if (value === undefined) return undefined;
    if (typeof value === 'string') return value;
    return value.kind === 'plaintext' ? value.value : { value: value.value };
  }

  severity(value: lsp.DiagnosticSeverity | undefined): number {
    const { MarkerSeverity } = this.monaco;
    switch (value) {
      case 2:
        return MarkerSeverity.Warning;
      case 3:
        return MarkerSeverity.Info;
      case 4:
        return MarkerSeverity.Hint;
      default:
        return MarkerSeverity.Error;
    }
  }

  marker(diagnostic: lsp.Diagnostic): editor.IMarkerData {
    const { MarkerTag } = this.monaco;
    const range = this.fromRange(diagnostic.range);
    const code = diagnostic.code === undefined ? undefined : String(diagnostic.code);
    const href = diagnostic.codeDescription?.href;
    return {
      severity: this.severity(diagnostic.severity),
      message: typeof diagnostic.message === 'string' ? diagnostic.message : diagnostic.message.value,
      source: diagnostic.source,
      code: code !== undefined && href ? { value: code, target: this.monaco.Uri.parse(href) } : code,
      startLineNumber: range.startLineNumber,
      startColumn: range.startColumn,
      endLineNumber: range.endLineNumber,
      endColumn: range.endColumn,
      tags: diagnostic.tags?.map((tag) => (tag === 1 ? MarkerTag.Unnecessary : MarkerTag.Deprecated)),
      relatedInformation: diagnostic.relatedInformation?.map((info) => {
        const related = this.fromRange(info.location.range);
        return { resource: this.fromUri(info.location.uri), message: info.message, ...related };
      }),
    };
  }

  completionKind(kind: lsp.CompletionItemKind | undefined): languages.CompletionItemKind {
    const name = kind === undefined ? undefined : COMPLETION_KINDS[kind];
    return this.monaco.languages.CompletionItemKind[name ?? 'Text'];
  }

  symbolKind(kind: lsp.SymbolKind): languages.SymbolKind {
    return Math.max(0, kind - 1) as languages.SymbolKind;
  }

  command(command: lsp.Command | undefined, clientId: string): languages.Command | undefined {
    if (!command) return undefined;
    if (command.command === 'editor.action.triggerSuggest' || command.command === 'editor.action.triggerParameterHints') return { id: command.command, title: command.title };
    return { id: EXECUTE_COMMAND, title: command.title, arguments: [clientId, command.command, command.arguments] };
  }

  location(location: lsp.Location): languages.Location {
    return { uri: this.fromUri(location.uri), range: this.fromRange(location.range) };
  }

  /** Locations, links or nothing, in the shape Monaco's definition-like providers return. */
  locations(result: lsp.Location | lsp.Location[] | lsp.LocationLink[] | null | undefined): languages.Definition | languages.LocationLink[] | undefined {
    if (!result) return undefined;
    const list = Array.isArray(result) ? result : [result];
    return list.map((item) => {
      if ('targetUri' in item) {
        return {
          uri: this.fromUri(item.targetUri),
          range: this.fromRange(item.targetRange),
          originSelectionRange: item.originSelectionRange ? this.fromRange(item.originSelectionRange) : undefined,
          targetSelectionRange: this.fromRange(item.targetSelectionRange),
        };
      }
      return this.location(item);
    });
  }

  textEdit(edit: lsp.TextEdit): languages.TextEdit {
    return { range: this.fromRange(edit.range), text: edit.newText };
  }

  workspaceEdit(edit: lsp.WorkspaceEdit | null | undefined): languages.WorkspaceEdit {
    const edits: languages.IWorkspaceTextEdit[] = [];
    const push = (uri: string, list: readonly (lsp.TextEdit | lsp.AnnotatedTextEdit | lsp.SnippetTextEdit)[]) => {
      const resource = this.fromUri(uri);
      for (const item of list) {
        if ('newText' in item) edits.push({ resource, textEdit: this.textEdit(item), versionId: undefined });
      }
    };
    if (edit?.documentChanges) {
      for (const change of edit.documentChanges) if ('textDocument' in change) push(change.textDocument.uri, change.edits);
    } else if (edit?.changes) {
      for (const [uri, list] of Object.entries(edit.changes)) push(uri, list);
    }
    return { edits };
  }

  /** The URIs a workspace edit touches. */
  editedUris(edit: lsp.WorkspaceEdit | null | undefined): string[] {
    if (edit?.documentChanges) return edit.documentChanges.flatMap((change) => ('textDocument' in change ? [change.textDocument.uri] : []));
    return Object.keys(edit?.changes ?? {});
  }

  documentSymbols(result: (lsp.DocumentSymbol | lsp.SymbolInformation)[] | null | undefined): languages.DocumentSymbol[] {
    return (result ?? []).map((symbol) => this.documentSymbol(symbol));
  }

  private documentSymbol(symbol: lsp.DocumentSymbol | lsp.SymbolInformation): languages.DocumentSymbol {
    const tags = symbol.tags?.includes(1) ? [this.monaco.languages.SymbolTag.Deprecated] : [];
    if ('location' in symbol) {
      const range = this.fromRange(symbol.location.range);
      return { name: symbol.name, detail: '', kind: this.symbolKind(symbol.kind), tags, containerName: symbol.containerName, range, selectionRange: range };
    }
    return {
      name: symbol.name,
      detail: symbol.detail ?? '',
      kind: this.symbolKind(symbol.kind),
      tags,
      range: this.fromRange(symbol.range),
      selectionRange: this.fromRange(symbol.selectionRange),
      children: symbol.children?.map((child) => this.documentSymbol(child)),
    };
  }
}

function escapeMarkdown(text: string): string {
  return text.replace(/[\\`*_{}[\]()#+\-.!|<>]/g, '\\$&').replaceAll('\n', '  \n');
}

export const isPosition = (value: IRange | IPosition): value is IPosition => 'lineNumber' in value && !('startLineNumber' in value);
