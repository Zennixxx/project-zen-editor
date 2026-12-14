import type { Change } from '../../services/git';
import { copyText, revealEntry } from '../../services/files';
import { popoutParams } from '../../services/window';
import { notify } from '../../store/notifications';
import { openContextMenu } from '../../store/overlays';
import { useWorkspace } from '../../store/workspace';
import type { MenuEntry } from '../../ui';
import { openInEditor } from '../explorer/actions';
import { relativeTo } from '../explorer/store';
import { openGitDiff } from '../editor/editors';
import { diffParamsOf } from './model';
import { discardChanges, stageFiles, unstageFiles, useScm } from './store';

/** Opens a change as a diff. Conflicts and popout windows open the plain file instead. */
export function openChange(change: Change, preview: boolean): void {
  const params = diffParamsOf(change, useScm.getState().git.root);
  if (!params || popoutParams()) openInEditor(change.path, preview);
  else openGitDiff(params, preview);
}

/** The change to show for a file: working tree first, then the index. */
export function changeOfFile(path: string): Change | undefined {
  const { groups } = useScm.getState();
  return [...groups.conflict, ...groups.unstaged, ...groups.untracked, ...groups.staged].find((change) => change.path === path);
}

export function openChangesOf(path: string | null): void {
  const change = path ? changeOfFile(path) : undefined;
  if (change) openChange(change, false);
  else notify('info', 'No changes', 'The active file has no uncommitted changes.');
}

export function changeMenu(change: Change, x: number, y: number): void {
  const separator: MenuEntry = { type: 'separator' };
  const staged = change.group === 'staged';
  const { folder } = useWorkspace.getState();
  const entries: MenuEntry[] = [
    { label: 'Open Changes', disabled: change.group === 'conflict', onSelect: () => openChange(change, false) },
    { label: 'Open File', onSelect: () => openInEditor(change.path, false) },
    separator,
    staged ? { label: 'Unstage Changes', onSelect: () => void unstageFiles([change.path]) } : { label: 'Stage Changes', onSelect: () => void stageFiles([change.path]) },
  ];
  if (!staged) entries.push({ label: 'Discard Changes', danger: true, onSelect: () => void discardChanges([change]) });
  entries.push(
    separator,
    { label: 'Copy Path', onSelect: () => void copyText(change.path) },
    { label: 'Copy Relative Path', disabled: !folder, onSelect: () => void copyText(relativeTo(folder, change.path)) },
    { label: 'Reveal in File Explorer', onSelect: () => void revealEntry(change.path) },
  );
  openContextMenu(x, y, entries);
}
