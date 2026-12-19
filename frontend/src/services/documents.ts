import { Service } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/documents';
import type { DocumentData } from './events';
import { isDesktop } from './runtime';

export type SyncedDocument = DocumentData;

export interface DocumentUpdate {
  path: string;
  text: string;
  dirty: boolean;
  etag: string;
  encoding: string;
  eol: string;
  origin: string;
}

const memoryDocs = new Map<string, SyncedDocument>();

export async function openSyncedDocument(req: DocumentUpdate): Promise<SyncedDocument> {
  if (isDesktop()) return Service.Open(req);
  const existing = memoryDocs.get(req.path);
  if (existing) return existing;
  const doc: SyncedDocument = {
    path: req.path,
    text: req.text,
    dirty: req.dirty,
    version: 1,
    etag: req.etag,
    encoding: req.encoding,
    eol: req.eol,
  };
  memoryDocs.set(req.path, doc);
  return doc;
}

export async function getSyncedDocument(path: string): Promise<SyncedDocument | null> {
  if (isDesktop()) return Service.Get(path);
  return memoryDocs.get(path) ?? null;
}

export async function updateSyncedDocument(req: DocumentUpdate): Promise<SyncedDocument> {
  if (isDesktop()) return Service.Update(req);
  const prev = memoryDocs.get(req.path);
  const doc: SyncedDocument = {
    path: req.path,
    text: req.text,
    dirty: req.dirty,
    version: (prev?.version ?? 0) + 1,
    etag: req.etag,
    encoding: req.encoding,
    eol: req.eol,
  };
  memoryDocs.set(req.path, doc);
  return doc;
}

export async function markSyncedDocumentSaved(path: string, etag: string, origin: string): Promise<SyncedDocument> {
  if (isDesktop()) return Service.MarkSaved(path, etag, origin);
  const prev = memoryDocs.get(path);
  const doc: SyncedDocument = {
    path,
    text: prev?.text ?? '',
    dirty: false,
    version: (prev?.version ?? 0) + 1,
    etag,
    encoding: prev?.encoding ?? 'utf8',
    eol: prev?.eol ?? 'lf',
  };
  memoryDocs.set(path, doc);
  return doc;
}

export async function closeSyncedDocument(path: string, origin: string): Promise<void> {
  if (isDesktop()) {
    await Service.Close(path, origin);
    return;
  }
  const doc = memoryDocs.get(path);
  if (doc && !doc.dirty) memoryDocs.delete(path);
}

export async function discardSyncedDocument(path: string, origin: string): Promise<void> {
  if (isDesktop()) {
    await Service.Discard(path, origin);
    return;
  }
  memoryDocs.delete(path);
}

export async function listSyncedDocuments(): Promise<SyncedDocument[]> {
  if (isDesktop()) return (await Service.List()) ?? [];
  return [...memoryDocs.values()];
}
