import type * as lsp from 'vscode-languageserver-types';
import { ensureLoaded, modelOf, release, retain, useDocs } from '../editor/documents';
import type { MonacoApi } from '../editor/loadMonaco';
import type { Converter } from './convert';
import { fsPathFromLspUri, pathKey } from './uri';

const MAX_PINNED = 24;
const MAX_PRELOAD = 40;

/** Files that only an LSP result needed; kept loaded for a while so peek views and edits find their models. */
const pinned: string[] = [];

/** The path under which the editor knows a file, so drive letter case and separators never open it twice. */
export function resolveDocPath(path: string): string {
  const key = pathKey(path);
  return Object.keys(useDocs.getState().docs).find((known) => pathKey(known) === key) ?? path;
}

/** Makes sure the files behind these URIs have models. */
export async function ensureModels(uris: Iterable<string>): Promise<void> {
  const paths = new Set<string>();
  for (const uri of uris) {
    const path = fsPathFromLspUri(uri);
    if (path !== null) paths.add(resolveDocPath(path));
    if (paths.size >= MAX_PRELOAD) break;
  }
  for (const path of paths) {
    if (pinned.includes(path)) {
      pinned.splice(pinned.indexOf(path), 1);
    } else if (!modelOf(path)) {
      retain(path);
      await ensureLoaded(path).catch((error: unknown) => console.error('load file for language server', error));
    } else {
      continue;
    }
    pinned.push(path);
  }
  while (pinned.length > MAX_PINNED) {
    const oldest = pinned.shift();
    if (oldest) release(oldest);
  }
}

/** Applies a server's workspace edit to the open (or just loaded) models. Returns false when a file is not available. */
export async function applyWorkspaceEdit(monaco: MonacoApi, convert: Converter, edit: lsp.WorkspaceEdit): Promise<boolean> {
  await ensureModels(convert.editedUris(edit));
  const byResource = new Map<string, { uri: ReturnType<Converter['fromUri']>; edits: { range: ReturnType<Converter['fromRange']>; text: string }[] }>();
  for (const item of convert.workspaceEdit(edit).edits) {
    if (!('textEdit' in item)) continue;
    const key = item.resource.toString();
    const entry = byResource.get(key) ?? { uri: item.resource, edits: [] };
    entry.edits.push({ range: item.textEdit.range, text: item.textEdit.text });
    byResource.set(key, entry);
  }
  const targets = [...byResource.values()].map((entry) => ({ model: monaco.editor.getModel(entry.uri), edits: entry.edits }));
  if (targets.some((target) => !target.model)) return false;
  for (const { model, edits } of targets) {
    model?.pushStackElement();
    model?.pushEditOperations(null, edits, () => null);
    model?.pushStackElement();
  }
  return true;
}
