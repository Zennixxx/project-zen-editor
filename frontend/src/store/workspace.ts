import { create } from 'zustand';
import { EVENTS, onEvent } from '../services/events';
import { runBeforeClose } from '../services/window';
import { closeFolderPath, currentFolder, openFolderPath, pickFolder, recentFolders, removeRecentFolder, type Recent } from '../services/workspace';
import { notify } from './notifications';

interface WorkspaceState {
  /** The open folder, or '' when there is none. */
  folder: string;
  recent: Recent[];
}

export const useWorkspace = create<WorkspaceState>(() => ({ folder: '', recent: [] }));

/** Must finish before the first render: the layout and tree depend on the folder. */
export async function initWorkspace(): Promise<void> {
  const [folder, recent] = await Promise.all([currentFolder(), recentFolders()]);
  useWorkspace.setState({ folder, recent });
}

/** Every window reloads, so all state is rebuilt for the new folder. */
export function followWorkspaceChanges(): () => void {
  return onEvent(EVENTS.workspaceChanged, () => location.reload());
}

let switching = false;

/** True between saving this folder's session and the reload into the next one. */
export const isSwitchingFolder = (): boolean => switching;

export async function openFolder(path: string): Promise<void> {
  await runBeforeClose();
  switching = true;
  try {
    await openFolderPath(path);
  } catch (error) {
    switching = false;
    notify('error', 'Could not open folder', String(error));
    await removeRecentFolder(path);
    useWorkspace.setState({ recent: await recentFolders() });
  }
}

export async function pickAndOpenFolder(): Promise<void> {
  const path = await pickFolder();
  if (path) await openFolder(path);
}

export async function closeFolder(): Promise<void> {
  await runBeforeClose();
  switching = true;
  await closeFolderPath();
}

export function folderName(folder: string): string {
  return folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;
}
