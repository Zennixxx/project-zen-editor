import type { DockviewApi, DockviewGroupPanel, IDockviewPanel } from 'dockview-react';
import { EVENTS, onEvent } from '../../services/events';
import { copyText, revealEntry, type Moved } from '../../services/files';
import { onBeforeClose } from '../../services/window';
import { notify } from '../../store/notifications';
import { openContextMenu, showDialog } from '../../store/overlays';
import { isSwitchingFolder, useWorkspace } from '../../store/workspace';
import type { MenuEntry } from '../../ui';
import { getDock } from '../../workbench/dockInstance';
import { baseName, relativeTo } from '../explorer/store';
import { isMarkdownPath } from '../markdown/MarkdownPreviewPanel';
import { diffTitle, type GitDiffParams } from '../scm/model';
import { checkDisk, discard, flushBackups, flushDocumentSync, isDirty, movedTo, reloadFromDisk, restoreBackups, retarget, save, setDocumentHandlers, windowBlurred } from './documents';
import { flushSession, forgetFile, initSession, pruneViewStates, rememberFile } from './session';

export interface FileParams {
  path: string;
  preview?: boolean;
  pinned?: boolean;
}

export interface CursorTarget {
  line: number;
  column: number;
  length: number;
}

const MODEL_RETIRE_MS = 500;
export const FILE_PREFIX = 'file::';
export const DIFF_PREFIX = 'diff::';
export const GIT_DIFF_PREFIX = 'gitdiff::';
export const MD_PREVIEW_PREFIX = 'mdpreview::';

export const isFilePanel = (panel: IDockviewPanel): boolean => panel.id.startsWith(FILE_PREFIX);
export const isDiffPanel = (panel: IDockviewPanel): boolean => panel.id.startsWith(DIFF_PREFIX);
export const isGitDiffPanel = (panel: IDockviewPanel): boolean => panel.id.startsWith(GIT_DIFF_PREFIX);
export const isMdPreviewPanel = (panel: IDockviewPanel): boolean => panel.id.startsWith(MD_PREVIEW_PREFIX);
export const isEditorPanel = (panel: IDockviewPanel): boolean => isFilePanel(panel) || isDiffPanel(panel) || isGitDiffPanel(panel) || isMdPreviewPanel(panel);

const paramsOf = (panel: IDockviewPanel): FileParams => panel.params as unknown as FileParams;

export interface EditorRequest {
  position?: CursorTarget;
  focus: boolean;
}

const pendingReveals = new Map<string, EditorRequest>();
const keepFocus = new Set<string>();

/** Hands an editor what it was opened for, once. */
export function takeReveal(panelId: string): EditorRequest | undefined {
  const request = pendingReveals.get(panelId);
  pendingReveals.delete(panelId);
  return request;
}

/** True once after a preview open: the view that opened the file keeps the keyboard. */
export function consumeKeepFocus(panelId: string): boolean {
  return keepFocus.delete(panelId);
}

type RevealListener = (panelId: string) => void;
const revealListeners = new Set<RevealListener>();

export function onReveal(listener: RevealListener): () => void {
  revealListeners.add(listener);
  return () => revealListeners.delete(listener);
}

function dockApi(): DockviewApi | null {
  return getDock()?.api ?? null;
}

export function filePanels(): IDockviewPanel[] {
  return dockApi()?.panels.filter(isFilePanel) ?? [];
}

const panelsOf = (path: string): IDockviewPanel[] => filePanels().filter((panel) => paramsOf(panel).path === path);

function newPanelId(): string {
  return `${FILE_PREFIX}${crypto.randomUUID()}`;
}

function addFilePanel(api: DockviewApi, params: FileParams, position: Parameters<DockviewApi['addPanel']>[0]['position']): IDockviewPanel {
  return api.addPanel({ id: newPanelId(), component: 'file', tabComponent: 'file', title: baseName(params.path), params: { ...params }, position });
}

function closeWelcome(api: DockviewApi): void {
  api.getPanel('welcome')?.api.close();
}

export function makePermanent(panel: IDockviewPanel): void {
  if (paramsOf(panel).preview) panel.api.updateParameters({ preview: false });
}

export interface OpenOptions {
  preview?: boolean;
  position?: CursorTarget;
}

export async function openFile(path: string, { preview = false, position }: OpenOptions = {}): Promise<void> {
  const dock = getDock();
  if (!dock) return;
  const { api } = dock;
  const group = dock.editorGroup();
  const existing = panelsOf(path);
  let panel = existing.find((candidate) => candidate.group === group) ?? existing[0];

  if (panel) {
    if (!preview) makePermanent(panel);
    if (preview && !panel.api.isActive) keepFocus.add(panel.id);
    panel.api.setActive();
  } else {
    const previewPanel = group?.panels.find((candidate) => isFilePanel(candidate) && paramsOf(candidate).preview && !isDirty(paramsOf(candidate).path));
    const index = previewPanel ? group?.panels.indexOf(previewPanel) : undefined;
    panel = addFilePanel(api, { path, preview }, group ? { referenceGroup: group, index } : undefined);
    if (preview) keepFocus.add(panel.id);
    previewPanel?.api.close();
    closeWelcome(api);
  }
  rememberFile(path);
  if (!preview) keepFocus.delete(panel.id);
  if (position || !preview) {
    pendingReveals.set(panel.id, { position, focus: !preview });
    revealListeners.forEach((listener) => listener(panel.id));
  }
}

/** Opens the active file a second time, in a new group beside it. */
export function splitActive(): void {
  const api = dockApi();
  const active = api?.activePanel;
  if (!api || !active || !isFilePanel(active)) return;
  addFilePanel(api, { path: paramsOf(active).path }, { referencePanel: active.id, direction: 'right' });
}

export function togglePin(panel: IDockviewPanel): void {
  const params = paramsOf(panel);
  const pinned = !params.pinned;
  panel.api.updateParameters({ pinned, preview: false });
  const others = panel.group.panels.filter((candidate) => candidate !== panel);
  const index = others.filter((candidate) => isFilePanel(candidate) && paramsOf(candidate).pinned).length;
  panel.api.moveTo({ group: panel.group, index });
}

/** Closes a tab, asking first when it holds the last view of unsaved changes. */
export async function closePanel(panel: IDockviewPanel): Promise<boolean> {
  if (isFilePanel(panel)) {
    const { path } = paramsOf(panel);
    if (isDirty(path) && panelsOf(path).length === 1) {
      panel.api.setActive();
      const choice = await showDialog(`Save changes to ${baseName(path)}?`, <p>Your changes will be lost if you don't save them.</p>, [
        { label: "Don't Save", value: 'discard' as const },
        { label: 'Cancel', value: 'cancel' as const },
        { label: 'Save', value: 'save' as const, variant: 'primary' },
      ]);
      if (!choice || choice === 'cancel') return false;
      if (choice === 'save') {
        await save(path);
        if (isDirty(path)) return false;
      } else {
        await discard(path);
      }
    }
  }
  panel.api.close();
  return true;
}

async function closeMany(panels: IDockviewPanel[]): Promise<void> {
  for (const panel of panels) {
    if (isEditorPanel(panel) && !(await closePanel(panel))) return;
  }
}

const unpinned = (panels: IDockviewPanel[]) => panels.filter((panel) => !isFilePanel(panel) || !paramsOf(panel).pinned);

export function closeOthers(panel: IDockviewPanel): Promise<void> {
  return closeMany(unpinned(panel.group.panels).filter((other) => other !== panel));
}

export function closeToTheRight(panel: IDockviewPanel): Promise<void> {
  const { panels } = panel.group;
  return closeMany(unpinned(panels.slice(panels.indexOf(panel) + 1)));
}

export function closeGroup(group: DockviewGroupPanel): Promise<void> {
  return closeMany(unpinned(group.panels));
}

export function closeAllEditors(): Promise<void> {
  return closeMany(unpinned(filePanels()));
}

export function openMarkdownPreview(path: string, toSide = true): void {
  const dock = getDock();
  if (!dock) return;
  const { api } = dock;
  const id = `${MD_PREVIEW_PREFIX}${path}`;
  const existing = api.getPanel(id);
  if (existing) {
    existing.api.setActive();
    return;
  }
  const active = api.activePanel;
  const group = dock.editorGroup();
  const position =
    toSide && active && isFilePanel(active)
      ? { referencePanel: active.id, direction: 'right' as const }
      : group
        ? { referenceGroup: group }
        : undefined;
  api.addPanel({
    id,
    component: 'mdpreview',
    tabComponent: 'editor',
    title: `Preview ${baseName(path)}`,
    params: { path },
    position,
  });
  closeWelcome(api);
}

/** Flushes pending buffer sync and closes the dockview panel without discarding edits. */
export async function detachFilePanel(panel: IDockviewPanel): Promise<void> {
  if (!isFilePanel(panel)) return;
  const { path } = paramsOf(panel);
  await flushDocumentSync(path);
  panel.api.close();
}

export function showTabMenu(panel: IDockviewPanel, x: number, y: number): void {
  const { path, pinned } = paramsOf(panel);
  const { folder } = useWorkspace.getState();
  const separator: MenuEntry = { type: 'separator' };
  const entries: MenuEntry[] = [
    { label: 'Close', shortcut: 'Ctrl+W', onSelect: () => void closePanel(panel) },
    { label: 'Close Others', onSelect: () => void closeOthers(panel) },
    { label: 'Close to the Right', onSelect: () => void closeToTheRight(panel) },
    { label: 'Close All', onSelect: () => void closeGroup(panel.group) },
    separator,
    { label: pinned ? 'Unpin' : 'Pin', onSelect: () => togglePin(panel) },
    { label: 'Keep Open', disabled: !paramsOf(panel).preview, onSelect: () => makePermanent(panel) },
    { label: 'Move into New Window', onSelect: () => void getDock()?.detach(panel.id) },
  ];
  if (isMarkdownPath(path)) {
    entries.push({ label: 'Open Preview to the Side', shortcut: 'Ctrl+K V', onSelect: () => openMarkdownPreview(path, true) });
  }
  entries.push(
    separator,
    { label: 'Copy Path', onSelect: () => void copyText(path) },
    { label: 'Copy Relative Path', disabled: !folder, onSelect: () => void copyText(relativeTo(folder, path)) },
    { label: 'Reveal in File Explorer', onSelect: () => void revealEntry(path) },
  );
  openContextMenu(x, y, entries);
}

export async function moveOpenFiles(moves: readonly Moved[]): Promise<void> {
  const disposeOldModels = await retarget(moves);
  for (const panel of filePanels()) {
    const to = movedTo(paramsOf(panel).path, moves);
    if (!to) continue;
    forgetFile(paramsOf(panel).path);
    panel.api.updateParameters({ path: to });
    panel.api.setTitle(baseName(to));
  }
  // React swaps the editors after this tick; a model must outlive the editor showing it.
  window.setTimeout(disposeOldModels, MODEL_RETIRE_MS);
}

function openCompare(path: string): void {
  const api = dockApi();
  if (!api) return;
  const id = `${DIFF_PREFIX}${path}`;
  const existing = api.getPanel(id);
  if (existing) return existing.api.setActive();
  const group = getDock()?.editorGroup();
  api.addPanel({ id, component: 'diff', tabComponent: 'editor', title: `${baseName(path)} (Disk ↔ Editor)`, params: { path }, position: group ? { referenceGroup: group } : undefined });
}

/** Opens the change of a file as a diff tab; a preview tab is replaced by the next preview. */
export function openGitDiff(params: GitDiffParams, preview: boolean): void {
  const dock = getDock();
  if (!dock) return;
  const { api } = dock;
  const id = `${GIT_DIFF_PREFIX}${params.group}::${params.path}`;
  const existing = api.getPanel(id);
  if (existing) {
    if (!preview) existing.api.updateParameters({ preview: false });
    existing.api.setActive();
    return;
  }
  const group = dock.editorGroup();
  const previous = group?.panels.find((panel) => isGitDiffPanel(panel) && (panel.params as GitDiffParams | undefined)?.preview);
  const index = previous ? group?.panels.indexOf(previous) : undefined;
  api.addPanel({
    id,
    component: 'gitdiff',
    tabComponent: 'gitdiff',
    title: diffTitle(params, baseName(params.path)),
    params: { ...params, preview },
    position: group ? { referenceGroup: group, index } : undefined,
  });
  previous?.api.close();
  closeWelcome(api);
}

export async function resolveConflict(path: string, choice: 'compare' | 'overwrite' | 'reload'): Promise<void> {
  if (choice === 'compare') return openCompare(path);
  dockApi()?.getPanel(`${DIFF_PREFIX}${path}`)?.api.close();
  if (choice === 'overwrite') return save(path, true);
  return reloadFromDisk(path);
}

async function askConflict(path: string): Promise<void> {
  const { folder } = useWorkspace.getState();
  const shown = folder && path.startsWith(folder) ? relativeTo(folder, path) : path;
  const choice = await showDialog(
    'File changed on disk',
    <>
      <p>
        <span className="font-mono text-xs">{shown}</span> was modified outside the editor while it has unsaved changes.
      </p>
      <p className="text-descriptionForeground mt-2 text-xs">Reload discards your edits. Overwrite replaces the version on disk.</p>
    </>,
    [
      { label: 'Compare', value: 'compare' as const },
      { label: 'Overwrite', value: 'overwrite' as const, variant: 'danger' },
      { label: 'Reload', value: 'reload' as const, variant: 'primary' },
    ],
  );
  if (choice) await resolveConflict(path, choice);
}

function onFileDeleted(path: string): void {
  forgetFile(path);
  panelsOf(path).forEach((panel) => panel.api.close());
}

function prune(): void {
  pruneViewStates(new Set(filePanels().map((panel) => paramsOf(panel).path)));
}

let wired = false;

/** Restores session state; must finish before the dock lays out saved tabs. */
export async function startEditors(): Promise<string[]> {
  if (!wired) {
    wired = true;
    setDocumentHandlers({
      onFirstEdit: (path) => panelsOf(path).forEach(makePermanent),
      onConflict: (path) => void askConflict(path),
      onDeleted: onFileDeleted,
    });
    onEvent(EVENTS.filesChanged, ({ dirs }) => checkDisk(dirs ?? []));
    onEvent(EVENTS.editorOpen, ({ path, preview, line, column, length }) => void openFile(path, { preview, position: line > 0 ? { line, column, length } : undefined }));
    onEvent(EVENTS.editorMoved, ({ moves }) => void moveOpenFiles(moves ?? []));
    window.addEventListener('focus', () => checkDisk());
    window.addEventListener('blur', windowBlurred);
    onBeforeClose(async () => {
      prune();
      await Promise.all([flushBackups(), flushSession(), getDock()?.flushLayout()]);
    });
    window.addEventListener('beforeunload', () => {
      // A folder switch already saved everything, and Go now points at the next folder.
      if (!isSwitchingFolder()) void Promise.all([flushBackups(), flushSession()]);
    });
  }
  await initSession();
  try {
    return await restoreBackups();
  } catch (error) {
    notify('error', 'Could not restore unsaved files', String(error));
    return [];
  }
}

/** Gives every restored buffer a tab, in case the saved layout did not have one. */
export function showOrphanBackups(paths: string[]): void {
  for (const path of paths) if (panelsOf(path).length === 0) void openFile(path);
}
