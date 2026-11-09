import { createElement } from 'react';
import { EVENTS, emitEvent } from '../../services/events';
import { copyEntries, copyText, createDir, createFile, deleteEntries, moveEntries, renameEntry, revealEntry, type Moved } from '../../services/files';
import { popoutParams } from '../../services/window';
import { notify } from '../../store/notifications';
import { showDialog } from '../../store/overlays';
import { useWorkspace } from '../../store/workspace';
import { openFile, moveOpenFiles } from '../editor/editors';
import { baseName, loadDir, parentOf, relativeTo, setExpanded, useExplorer, type Creating } from './store';

function report(title: string, error: unknown): void {
  notify('error', title, String(error).replace(/^Error: /, ''));
}

/** Opens a file in the main window, also when the view lives in a popout. */
export function openInEditor(path: string, preview: boolean, position?: { line: number; column: number; length: number }): void {
  if (popoutParams()) emitEvent(EVENTS.editorOpen, { path, preview, line: position?.line ?? 0, column: position?.column ?? 0, length: position?.length ?? 0 });
  else void openFile(path, { preview, position });
}

function followMoves(moves: Moved[]): void {
  if (moves.length === 0) return;
  if (popoutParams()) emitEvent(EVENTS.editorMoved, { moves });
  else void moveOpenFiles(moves);
}

function refreshParents(paths: string[]): void {
  new Set(paths.map(parentOf)).forEach((dir) => void loadDir(dir));
}

export function selectedPaths(): string[] {
  const { selection, focused } = useExplorer.getState();
  if (selection.size > 0) return [...selection];
  return focused ? [focused] : [];
}

export function startCreate(isDir: boolean, explicitDir?: string): void {
  const { focused, children } = useExplorer.getState();
  const { folder } = useWorkspace.getState();
  let dir = explicitDir ?? folder;
  if (!explicitDir && focused) {
    const isFolder = children[parentOf(focused)]?.find((entry) => entry.path === focused)?.isDir;
    dir = isFolder ? focused : parentOf(focused);
  }
  if (dir !== folder) setExpanded(dir, true);
  useExplorer.setState({ creating: { dir, isDir } });
}

export async function commitCreate(creating: Creating, name: string): Promise<void> {
  if (useExplorer.getState().creating !== creating) return;
  useExplorer.setState({ creating: null });
  if (!name.trim()) return;
  try {
    const path = await (creating.isDir ? createDir(creating.dir, name.trim()) : createFile(creating.dir, name.trim()));
    await loadDir(creating.dir);
    useExplorer.setState({ selection: new Set([path]), focused: path, anchor: path });
    if (!creating.isDir) openInEditor(path, false);
  } catch (error) {
    report('Could not create', error);
  }
}

export async function commitRename(path: string, name: string): Promise<void> {
  if (useExplorer.getState().renaming !== path) return;
  useExplorer.setState({ renaming: null });
  const trimmed = name.trim();
  if (!trimmed || trimmed === baseName(path)) return;
  try {
    const moved = await renameEntry(path, trimmed);
    followMoves([moved]);
    await loadDir(parentOf(path));
    useExplorer.setState({ selection: new Set([moved.to]), focused: moved.to, anchor: moved.to });
  } catch (error) {
    report('Could not rename', error);
  }
}

export async function deleteSelection(paths = selectedPaths()): Promise<void> {
  if (paths.length === 0) return;
  const what = paths.length === 1 ? `'${baseName(paths[0] ?? '')}'` : `${paths.length} items`;
  const body = createElement('p', null, `Move ${what} to the Recycle Bin? You can restore it from there.`);
  const confirmed = await showDialog('Delete', body, [
    { label: 'Cancel', value: false },
    { label: 'Move to Recycle Bin', value: true, variant: 'danger' },
  ]);
  if (!confirmed) return;
  try {
    await deleteEntries(paths);
    refreshParents(paths);
    useExplorer.setState({ selection: new Set(), focused: null });
  } catch (error) {
    report('Could not delete', error);
  }
}

export function clipboardPut(cut: boolean, paths = selectedPaths()): void {
  if (paths.length > 0) useExplorer.setState({ clipboard: { paths, cut } });
}

export async function clipboardPaste(target: string): Promise<void> {
  const { clipboard } = useExplorer.getState();
  if (!clipboard) return;
  try {
    if (clipboard.cut) {
      followMoves(await moveEntries(clipboard.paths, target));
      useExplorer.setState({ clipboard: null });
      refreshParents(clipboard.paths);
    } else {
      await copyEntries(clipboard.paths, target);
    }
    await loadDir(target);
  } catch (error) {
    report('Could not paste', error);
    refreshParents(clipboard.paths);
  }
}

export async function dropEntries(paths: string[], target: string, copy: boolean): Promise<void> {
  try {
    if (copy) await copyEntries(paths, target);
    else followMoves(await moveEntries(paths, target));
    refreshParents(paths);
    await loadDir(target);
  } catch (error) {
    report(copy ? 'Could not copy' : 'Could not move', error);
    refreshParents(paths);
  }
}

export function copyPaths(relative: boolean, paths = selectedPaths()): void {
  const { folder } = useWorkspace.getState();
  const text = paths.map((path) => (relative ? relativeTo(folder, path) : path)).join('\n');
  void copyText(text).catch((error: unknown) => report('Could not copy the path', error));
}

export function reveal(path: string): void {
  void revealEntry(path).catch((error: unknown) => report('Could not reveal', error));
}
