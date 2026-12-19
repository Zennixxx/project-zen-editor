import type { editor as MonacoEditor, IDisposable } from '@codingame/monaco-vscode-editor-api';
import { create } from 'zustand';
import {
  closeSyncedDocument,
  discardSyncedDocument,
  getSyncedDocument,
  markSyncedDocumentSaved,
  openSyncedDocument,
  updateSyncedDocument,
  type SyncedDocument,
} from '../../services/documents';
import { EVENTS, onEvent } from '../../services/events';
import { Encoding, EOL, readFile, setWatched, statPath, writeFile, type File, type Moved } from '../../services/files';
import { popoutParams } from '../../services/window';
import { deleteBackup, loadBackups, saveBackup, type Backup } from '../../services/workspace';
import { currentConfig } from '../../store/config';
import { notify } from '../../store/notifications';
import { parentOf } from '../explorer/store';
import { changedLines } from './lineDiff';
import { startMonaco, type MonacoApi } from './loadMonaco';

export type DocKind = 'text' | 'binary' | 'image' | 'tooLarge';

export interface DocMeta {
  path: string;
  status: 'loading' | 'ready' | 'error';
  error?: string;
  kind: DocKind;
  dirty: boolean;
  encoding: Encoding;
  eol: EOL;
  size: number;
  /** Reduced mode: no highlighting, minimap or folding. */
  large: boolean;
  conflict: boolean;
  deleted: boolean;
  /** Bumped when the content on disk replaced what a non-text view shows. */
  revision: number;
}

interface Doc {
  path: string;
  refs: number;
  model: MonacoEditor.ITextModel | null;
  listener: IDisposable | null;
  etag: string;
  /** Model version that matches the file; -1 when no version does (restored backup). */
  savedVersion: number;
  loading: Promise<void> | null;
  /** Saves and disk checks of one file run strictly one after another. */
  queue: Promise<void>;
  rewrite: boolean;
  applyingRemote: boolean;
  backupTimer: number | undefined;
  autoSaveTimer: number | undefined;
  syncTimer: number | undefined;
}

export interface DocumentHandlers {
  onFirstEdit: (path: string) => void;
  onConflict: (path: string) => void;
  /** The file is gone from disk and has no unsaved changes. */
  onDeleted: (path: string) => void;
}

export const LARGE_FILE_BYTES = 20 * 1024 * 1024;
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|bmp|ico|avif)$/i;
const BACKUP_DELAY_MS = 300;
const BACKUP_DELAY_BIG_MS = 2000;
const SYNC_DELAY_MS = 80;
const BIG_BUFFER_CHARS = 1 << 20;
const MAX_BACKUP_CHARS = 50 << 20;
const WATCH_OWNER = 'editor';

function windowOrigin(): string {
  return popoutParams()?.windowId ?? 'main';
}

export const useDocs = create<{ docs: Record<string, DocMeta> }>(() => ({ docs: {} }));

const docs = new Map<string, Doc>();
const backups = new Map<string, Backup>();
let handlers: DocumentHandlers | null = null;

export function setDocumentHandlers(next: DocumentHandlers): void {
  handlers = next;
}

const meta = (path: string): DocMeta | undefined => useDocs.getState().docs[path];

function patch(path: string, change: Partial<DocMeta>): void {
  useDocs.setState((state) => {
    const current = state.docs[path];
    return current ? { docs: { ...state.docs, [path]: { ...current, ...change } } } : state;
  });
}

function report(title: string, error: unknown): void {
  notify('error', title, String(error).replace(/^Error: /, ''));
}

function syncWatches(): void {
  const dirs = new Set([...docs.keys()].map(parentOf));
  void setWatched(WATCH_OWNER, [...dirs]).catch((error: unknown) => console.error('watch open files', error));
}

function createEntry(path: string): Doc {
  const doc: Doc = {
    path,
    refs: 0,
    model: null,
    listener: null,
    etag: '',
    savedVersion: 0,
    loading: null,
    queue: Promise.resolve(),
    rewrite: false,
    applyingRemote: false,
    backupTimer: undefined,
    autoSaveTimer: undefined,
    syncTimer: undefined,
  };
  docs.set(path, doc);
  useDocs.setState((state) => ({
    docs: {
      ...state.docs,
      [path]: { path, status: 'loading', kind: 'text', dirty: false, encoding: Encoding.UTF8, eol: EOL.LF, size: 0, large: false, conflict: false, deleted: false, revision: 0 },
    },
  }));
  syncWatches();
  return doc;
}

export function retain(path: string): void {
  (docs.get(path) ?? createEntry(path)).refs += 1;
}

// Deferred so a React StrictMode remount or a preview swap does not reload the file.
export function release(path: string): void {
  const doc = docs.get(path);
  if (!doc) return;
  doc.refs -= 1;
  queueMicrotask(() => {
    if (doc.refs <= 0 && docs.get(doc.path) === doc && !meta(doc.path)?.dirty) dispose(doc);
  });
}

function dispose(doc: Doc): void {
  window.clearTimeout(doc.backupTimer);
  window.clearTimeout(doc.autoSaveTimer);
  window.clearTimeout(doc.syncTimer);
  doc.listener?.dispose();
  doc.model?.dispose();
  docs.delete(doc.path);
  useDocs.setState((state) => {
    const next = { ...state.docs };
    delete next[doc.path];
    return { docs: next };
  });
  syncWatches();
  void closeSyncedDocument(doc.path, windowOrigin()).catch((error: unknown) => console.error('close synced document', error));
}

export function modelOf(path: string): MonacoEditor.ITextModel | null {
  return docs.get(path)?.model ?? null;
}

export function isDirty(path: string): boolean {
  return meta(path)?.dirty ?? false;
}

export function dirtyPaths(): string[] {
  return Object.values(useDocs.getState().docs)
    .filter((doc) => doc.dirty)
    .map((doc) => doc.path);
}

/** Loads the file the first time a view needs it. */
export function ensureLoaded(path: string): Promise<void> {
  const doc = docs.get(path);
  if (!doc) return Promise.resolve();
  if (meta(path)?.status === 'ready') return Promise.resolve();
  doc.loading ??= load(doc).finally(() => {
    doc.loading = null;
  });
  return doc.loading;
}

async function load(doc: Doc, encoding: Encoding = Encoding.$zero): Promise<void> {
  const backup = backups.get(doc.path);
  try {
    if (IMAGE_FILE.test(doc.path)) {
      const info = await statPath(doc.path);
      if (!info.exists) return handlers?.onDeleted(doc.path);
      doc.etag = info.etag;
      patch(doc.path, { kind: 'image', status: 'ready', size: info.size });
      return;
    }
    const info = await statPath(doc.path);
    const synced = !backup ? await getSyncedDocument(doc.path) : null;
    if (synced) {
      await createModelFromSynced(doc, synced);
      return;
    }
    if (!info.exists && !backup) return handlers?.onDeleted(doc.path);
    const file = info.exists ? await readFile(doc.path, (backup?.encoding as Encoding | undefined) ?? encoding) : null;
    if (file?.tooLarge) return patch(doc.path, { kind: 'tooLarge', status: 'ready', size: file.size });
    if (file?.binary) return patch(doc.path, { kind: 'binary', status: 'ready', size: file.size });
    await createModel(doc, file, backup);
  } catch (error) {
    patch(doc.path, { status: 'error', error: String(error).replace(/^Error: /, '') });
  }
}

async function createModelFromSynced(doc: Doc, synced: SyncedDocument): Promise<void> {
  const monaco = await startMonaco();
  const uri = monaco.Uri.file(doc.path);
  const size = synced.text.length;
  const large = size >= LARGE_FILE_BYTES;
  monaco.editor.getModel(uri)?.dispose();
  const model = monaco.editor.createModel(synced.text, large ? 'plaintext' : undefined, uri);
  const eol = (synced.eol as EOL) || EOL.LF;
  const encoding = (synced.encoding as Encoding) || Encoding.UTF8;
  model.setEOL(eol === EOL.CRLF ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);

  doc.model = model;
  doc.etag = synced.etag;
  doc.savedVersion = synced.dirty ? -1 : model.getAlternativeVersionId();
  doc.listener = model.onDidChangeContent(() => onContentChanged(doc));
  patch(doc.path, {
    status: 'ready',
    kind: 'text',
    encoding,
    eol,
    size,
    large,
    dirty: synced.dirty,
    deleted: false,
  });
  void openSyncedDocument({
    path: doc.path,
    text: synced.text,
    dirty: synced.dirty,
    etag: synced.etag,
    encoding,
    eol,
    origin: windowOrigin(),
  }).catch((error: unknown) => console.error('open synced document', error));
}

async function createModel(doc: Doc, file: File | null, backup: Backup | undefined): Promise<void> {
  const monaco = await startMonaco();
  const uri = monaco.Uri.file(doc.path);
  const size = file?.size ?? backup?.text.length ?? 0;
  const large = size >= LARGE_FILE_BYTES;
  monaco.editor.getModel(uri)?.dispose();
  const model = monaco.editor.createModel(backup?.text ?? file?.text ?? '', large ? 'plaintext' : undefined, uri);
  const eol = (backup?.eol as EOL | undefined) ?? file?.eol ?? EOL.LF;
  const encoding = (backup?.encoding as Encoding | undefined) ?? file?.encoding ?? Encoding.UTF8;
  model.setEOL(eol === EOL.CRLF ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);

  doc.model = model;
  doc.etag = backup?.etag ?? file?.etag ?? '';
  doc.savedVersion = backup ? -1 : model.getAlternativeVersionId();
  doc.listener = model.onDidChangeContent(() => onContentChanged(doc));
  patch(doc.path, {
    status: 'ready',
    kind: 'text',
    encoding,
    eol,
    size,
    large,
    dirty: backup !== undefined,
    deleted: file === null,
  });
  void openSyncedDocument({
    path: doc.path,
    text: model.getValue(),
    dirty: backup !== undefined,
    etag: doc.etag,
    encoding,
    eol,
    origin: windowOrigin(),
  }).catch((error: unknown) => console.error('open synced document', error));
  if (backup) {
    backups.delete(doc.path);
    enqueue(doc, () => check(doc));
  }
}

function scheduleSync(doc: Doc, dirty: boolean): void {
  window.clearTimeout(doc.syncTimer);
  doc.syncTimer = window.setTimeout(() => {
    doc.syncTimer = undefined;
    void pushSync(doc, dirty);
  }, SYNC_DELAY_MS);
}

async function pushSync(doc: Doc, dirty?: boolean): Promise<void> {
  window.clearTimeout(doc.syncTimer);
  doc.syncTimer = undefined;
  const info = meta(doc.path);
  if (!doc.model || !info) return;
  try {
    await updateSyncedDocument({
      path: doc.path,
      text: doc.model.getValue(),
      dirty: dirty ?? info.dirty,
      etag: doc.etag,
      encoding: info.encoding,
      eol: info.eol,
      origin: windowOrigin(),
    });
  } catch (error) {
    console.error('sync document update', error);
  }
}

/** Flushes pending document sync updates to Go so detached windows see the latest buffer. */
export async function flushDocumentSync(path?: string): Promise<void> {
  if (path) {
    const doc = docs.get(path);
    if (doc) await pushSync(doc);
    return;
  }
  await Promise.all([...docs.values()].filter((doc) => doc.syncTimer !== undefined).map((doc) => pushSync(doc)));
}

let syncStarted = false;

/** Subscribes to cross-window document changes. Idempotent across main and popout windows. */
export function startDocumentSync(): () => void {
  if (syncStarted) return () => undefined;
  syncStarted = true;
  return onEvent(EVENTS.documentChanged, ({ document, origin }) => {
    if (origin === windowOrigin()) return;
    const doc = docs.get(document.path);
    if (!doc?.model) return;
    void startMonaco().then((monaco) => {
      if (!doc.model) return;
      doc.applyingRemote = true;
      try {
        applyText(monaco, doc.model, document.text);
        doc.etag = document.etag;
        doc.savedVersion = document.dirty ? -1 : doc.model.getAlternativeVersionId();
        patch(doc.path, {
          dirty: document.dirty,
          encoding: (document.encoding as Encoding) || Encoding.UTF8,
          eol: (document.eol as EOL) || EOL.LF,
        });
      } finally {
        doc.applyingRemote = false;
      }
    });
  });
}

function onContentChanged(doc: Doc): void {
  if (doc.applyingRemote) return;
  const model = doc.model;
  if (!model) return;
  const dirty = model.getAlternativeVersionId() !== doc.savedVersion;
  const wasDirty = meta(doc.path)?.dirty;
  if (dirty !== wasDirty) patch(doc.path, { dirty });
  if (dirty && !wasDirty) handlers?.onFirstEdit(doc.path);
  scheduleBackup(doc, dirty);
  scheduleAutoSave(doc, dirty);
  scheduleSync(doc, dirty);
}

function scheduleBackup(doc: Doc, dirty: boolean): void {
  window.clearTimeout(doc.backupTimer);
  doc.backupTimer = undefined;
  if (!dirty) {
    void deleteBackup(doc.path).catch((error: unknown) => console.error('delete backup', error));
    return;
  }
  const length = doc.model?.getValueLength() ?? 0;
  doc.backupTimer = window.setTimeout(() => void writeBackup(doc), length > BIG_BUFFER_CHARS ? BACKUP_DELAY_BIG_MS : BACKUP_DELAY_MS);
}

async function writeBackup(doc: Doc): Promise<void> {
  window.clearTimeout(doc.backupTimer);
  doc.backupTimer = undefined;
  const info = meta(doc.path);
  if (!doc.model || !info?.dirty || doc.model.getValueLength() > MAX_BACKUP_CHARS) return;
  try {
    await saveBackup({ path: doc.path, text: doc.model.getValue(), etag: doc.etag, encoding: info.encoding, eol: info.eol });
  } catch (error) {
    console.error('save backup', error);
  }
}

/** Writes every pending backup now; called before a window goes away. */
export async function flushBackups(): Promise<void> {
  await Promise.all([...docs.values()].filter((doc) => doc.backupTimer !== undefined).map(writeBackup));
}

function scheduleAutoSave(doc: Doc, dirty: boolean): void {
  window.clearTimeout(doc.autoSaveTimer);
  const { autoSave, autoSaveDelay } = currentConfig();
  if (dirty && autoSave === 'afterDelay') doc.autoSaveTimer = window.setTimeout(() => autoSaveDoc(doc), autoSaveDelay);
}

function autoSaveDoc(doc: Doc): void {
  const info = meta(doc.path);
  if (info?.dirty && !info.conflict && !info.deleted) void save(doc.path);
}

/** Auto save hook: the editor widget lost focus. */
export function editorBlurred(path: string): void {
  const doc = docs.get(path);
  if (doc && currentConfig().autoSave === 'onFocusChange') autoSaveDoc(doc);
}

/** Auto save hook: the whole window lost focus. */
export function windowBlurred(): void {
  const { autoSave } = currentConfig();
  if (autoSave === 'onFocusChange' || autoSave === 'onWindowChange') docs.forEach(autoSaveDoc);
}

function enqueue(doc: Doc, task: () => Promise<void>): Promise<void> {
  doc.queue = doc.queue.then(task).catch((error: unknown) => report(`Could not process ${doc.path}`, error));
  return doc.queue;
}

/** Saves a file. `force` writes over a newer version on disk. */
export function save(path: string, force = false): Promise<void> {
  const doc = docs.get(path);
  return doc ? enqueue(doc, () => write(doc, force)) : Promise.resolve();
}

export async function saveAll(): Promise<void> {
  await Promise.all(dirtyPaths().map((path) => save(path)));
}

async function write(doc: Doc, force: boolean): Promise<void> {
  const model = doc.model;
  const info = meta(doc.path);
  if (!model || !info || (!info.dirty && !force && !doc.rewrite)) return;
  const monaco = await startMonaco();
  const version = model.getAlternativeVersionId();
  const result = await writeFile({
    path: doc.path,
    text: model.getValue(monaco.editor.EndOfLinePreference.TextDefined),
    encoding: info.encoding,
    eol: info.eol,
    etag: doc.etag,
    force,
  });
  if (result.conflict) {
    patch(doc.path, { conflict: true });
    handlers?.onConflict(doc.path);
    return;
  }
  doc.rewrite = false;
  doc.etag = result.etag;
  doc.savedVersion = version;
  const dirty = model.getAlternativeVersionId() !== version;
  patch(doc.path, { dirty, conflict: false, deleted: false });
  scheduleBackup(doc, dirty);
  if (!dirty) void markSyncedDocumentSaved(doc.path, result.etag, windowOrigin()).catch((error: unknown) => console.error('mark synced document saved', error));
}

/** Forgets unsaved edits, for a tab closed with "Don't Save". */
export async function discard(path: string): Promise<void> {
  const doc = docs.get(path);
  if (!doc) return;
  window.clearTimeout(doc.backupTimer);
  window.clearTimeout(doc.autoSaveTimer);
  window.clearTimeout(doc.syncTimer);
  doc.backupTimer = undefined;
  patch(path, { dirty: false, conflict: false });
  await Promise.all([deleteBackup(path), discardSyncedDocument(path, windowOrigin())]);
}

/** Replaces the buffer with what is on disk, keeping unchanged lines (and the cursor) in place. */
async function replaceFromDisk(doc: Doc, encoding: Encoding): Promise<void> {
  const model = doc.model;
  if (!model) return;
  const [monaco, file] = await Promise.all([startMonaco(), readFile(doc.path, encoding)]);
  if (file.binary || file.tooLarge) return;
  applyText(monaco, model, file.text);
  model.setEOL(file.eol === EOL.CRLF ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);
  doc.etag = file.etag;
  doc.savedVersion = model.getAlternativeVersionId();
  window.clearTimeout(doc.autoSaveTimer);
  patch(doc.path, { dirty: false, conflict: false, deleted: false, encoding: file.encoding, eol: file.eol, size: file.size });
  scheduleBackup(doc, false);
}

function applyText(monaco: MonacoApi, model: MonacoEditor.ITextModel, text: string): void {
  const oldLines = model.getValue(monaco.editor.EndOfLinePreference.LF).split('\n');
  const change = changedLines(oldLines, text.replaceAll('\r\n', '\n').split('\n'));
  if (!change) return;
  const lastLine = model.getLineCount();
  let range: InstanceType<MonacoApi['Range']>;
  let replacement: string;
  if (change.oldEnd < oldLines.length) {
    range = new monaco.Range(change.start + 1, 1, change.oldEnd + 1, 1);
    replacement = change.lines.map((line) => `${line}\n`).join('');
  } else if (change.start < oldLines.length && change.lines.length > 0) {
    range = new monaco.Range(change.start + 1, 1, lastLine, model.getLineMaxColumn(lastLine));
    replacement = change.lines.join('\n');
  } else {
    range = model.getFullModelRange();
    replacement = text;
  }
  model.pushEditOperations([], [{ range, text: replacement }], () => null);
}

export function reloadFromDisk(path: string): Promise<void> {
  const doc = docs.get(path);
  if (!doc) return Promise.resolve();
  return enqueue(doc, () => replaceFromDisk(doc, meta(path)?.encoding ?? Encoding.$zero));
}

/** Decodes the file again in another encoding. */
export async function reopenWithEncoding(path: string, encoding: Encoding): Promise<void> {
  const doc = docs.get(path);
  if (!doc) return;
  if (isDirty(path)) {
    notify('warning', 'Save the file first', 'Reopening with another encoding would discard your unsaved changes.');
    return;
  }
  if (doc.model) return enqueue(doc, () => replaceFromDisk(doc, encoding));
  patch(path, { status: 'loading' });
  doc.loading = load(doc, encoding).finally(() => {
    doc.loading = null;
  });
  return doc.loading;
}

/** Changes the encoding and writes the file in it right away. */
export function saveWithEncoding(path: string, encoding: Encoding): Promise<void> {
  const doc = docs.get(path);
  if (!doc) return Promise.resolve();
  doc.rewrite = true;
  patch(path, { encoding });
  return save(path);
}

export async function setEol(path: string, eol: EOL): Promise<void> {
  const doc = docs.get(path);
  if (!doc?.model || meta(path)?.eol === eol) return;
  const monaco = await startMonaco();
  doc.model.pushEOL(eol === EOL.CRLF ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);
  doc.rewrite = true;
  patch(path, { eol });
  onContentChanged(doc);
}

/** Leaves reduced mode: "Enable anyway" on the large file banner. */
export async function enableFullMode(path: string): Promise<void> {
  const doc = docs.get(path);
  if (!doc?.model) return;
  const monaco = await startMonaco();
  monaco.editor.setModelLanguage(doc.model, detectLanguage(monaco, path));
  patch(path, { large: false });
}

function detectLanguage(monaco: MonacoApi, path: string): string {
  const name = path.slice(Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/')) + 1).toLowerCase();
  const languages = monaco.languages.getLanguages();
  const byName = languages.find((language) => language.filenames?.some((candidate) => candidate.toLowerCase() === name));
  const byExtension = languages.find((language) => language.extensions?.some((extension) => name.endsWith(extension.toLowerCase())));
  return byName?.id ?? byExtension?.id ?? 'plaintext';
}

async function check(doc: Doc): Promise<void> {
  const info = meta(doc.path);
  if (!info || info.status !== 'ready') return;
  const disk = await statPath(doc.path);
  if (!disk.exists) {
    if (info.deleted) return;
    if (info.dirty) patch(doc.path, { deleted: true });
    else handlers?.onDeleted(doc.path);
    return;
  }
  if (info.deleted) patch(doc.path, { deleted: false });
  if (disk.etag === doc.etag) return;
  if (info.kind !== 'text') {
    doc.etag = disk.etag;
    patch(doc.path, { size: disk.size, revision: info.revision + 1 });
    return;
  }
  if (info.dirty) {
    if (!info.conflict) {
      patch(doc.path, { conflict: true });
      handlers?.onConflict(doc.path);
    }
    return;
  }
  await replaceFromDisk(doc, info.encoding);
}

/** Compares open files with the disk. Without `dirs`, checks all of them. */
export function checkDisk(dirs?: readonly string[]): void {
  const filter = dirs && new Set(dirs);
  docs.forEach((doc) => {
    if (!filter || filter.has(parentOf(doc.path))) void enqueue(doc, () => check(doc));
  });
}

/** Text on disk in the document's encoding, for the compare view. */
export async function diskText(path: string): Promise<string> {
  return (await readFile(path, meta(path)?.encoding ?? Encoding.$zero)).text;
}

function movedPath(path: string, moves: readonly Moved[]): string | null {
  for (const { from, to } of moves) {
    if (path === from) return to;
    if (path.startsWith(`${from}\\`) || path.startsWith(`${from}/`)) return to + path.slice(from.length);
  }
  return null;
}

/** New location of `path` after `moves`, or null when it did not move. */
export const movedTo = movedPath;

/**
 * Moves open documents to the new paths of renamed files. The returned function
 * disposes the old models; call it once no editor shows them any more.
 */
export async function retarget(moves: readonly Moved[]): Promise<() => void> {
  const retired: MonacoEditor.ITextModel[] = [];
  const affected = [...docs.values()].flatMap((doc) => {
    const to = movedPath(doc.path, moves);
    return to ? [{ doc, from: doc.path, to }] : [];
  });
  if (affected.length === 0) return () => undefined;
  const monaco = await startMonaco();
  for (const { doc, from, to } of affected) {
    const old = doc.model;
    const dirty = meta(from)?.dirty ?? false;
    if (old) {
      doc.listener?.dispose();
      const model = monaco.editor.createModel(old.getValue(), old.getLanguageId(), monaco.Uri.file(to));
      model.setEOL(old.getEOL() === '\r\n' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);
      doc.model = model;
      doc.savedVersion = dirty ? -1 : model.getAlternativeVersionId();
      doc.listener = model.onDidChangeContent(() => onContentChanged(doc));
      retired.push(old);
    }
    docs.delete(from);
    doc.path = to;
    // The panels retain the new path themselves when they switch to it.
    doc.refs = 0;
    docs.set(to, doc);
    useDocs.setState((state) => {
      const next = { ...state.docs };
      const current = next[from];
      delete next[from];
      if (current) next[to] = { ...current, path: to };
      return { docs: next };
    });
    if (dirty) {
      void deleteBackup(from);
      scheduleBackup(doc, true);
    }
    void statPath(to).then((info) => {
      doc.etag = info.etag;
    });
  }
  syncWatches();
  return () => retired.forEach((model) => model.dispose());
}

/** Brings back unsaved buffers from the last session. Returns their paths. */
export async function restoreBackups(): Promise<string[]> {
  const loaded = await loadBackups();
  await Promise.all(
    loaded.map(async (backup) => {
      backups.set(backup.path, backup);
      await ensureLoaded(createEntry(backup.path).path);
    }),
  );
  return loaded.map((backup) => backup.path);
}
