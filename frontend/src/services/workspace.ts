import { Service, type Backup, type Recent } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/workspace';
import { isDesktop } from './runtime';

export type { Backup, Recent };

export async function currentFolder(): Promise<string> {
  return isDesktop() ? Service.Current() : '';
}

export async function recentFolders(): Promise<Recent[]> {
  return isDesktop() ? ((await Service.RecentFolders()) ?? []) : [];
}

export const removeRecentFolder = (path: string): Promise<void> => Service.RemoveRecent(path);
export const pickFolder = (): Promise<string> => Service.PickFolder();
export const openFolderPath = (path: string): Promise<void> => Service.Open(path);
export const closeFolderPath = (): Promise<void> => Service.CloseFolder();

export async function saveSession(session: string): Promise<void> {
  if (isDesktop()) await Service.SaveSession(session);
}

export async function loadSession(): Promise<string> {
  return isDesktop() ? Service.LoadSession() : '';
}

export async function saveBackup(backup: Backup): Promise<void> {
  if (isDesktop()) await Service.SaveBackup(backup);
}

export async function deleteBackup(path: string): Promise<void> {
  if (isDesktop()) await Service.DeleteBackup(path);
}

export async function loadBackups(): Promise<Backup[]> {
  return isDesktop() ? ((await Service.LoadBackups()) ?? []) : [];
}
