import { Clipboard } from '@wailsio/runtime';
import { Encoding, EOL, Service, type Entry, type File, type Info, type Moved, type WriteRequest, type WriteResult } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/fs';
import { isDesktop } from './runtime';

export { Encoding, EOL };
export type { Entry, File, Info, Moved, WriteResult };

export const listDir = async (dir: string): Promise<Entry[]> => (await Service.ListDir(dir)) ?? [];
export const statPath = (path: string): Promise<Info> => Service.Stat(path);
export const readFile = (path: string, encoding: Encoding = Encoding.$zero): Promise<File> => Service.ReadFile(path, encoding);
export const readImage = (path: string): Promise<string> => Service.ReadImage(path);
export const writeFile = (request: WriteRequest): Promise<WriteResult> => Service.WriteFile(request);
export const createFile = (dir: string, name: string): Promise<string> => Service.CreateFile(dir, name);
export const createDir = (dir: string, name: string): Promise<string> => Service.CreateDir(dir, name);
export const renameEntry = (path: string, name: string): Promise<Moved> => Service.Rename(path, name);
export const moveEntries = async (paths: string[], dir: string): Promise<Moved[]> => (await Service.Move(paths, dir)) ?? [];
export const copyEntries = async (paths: string[], dir: string): Promise<string[]> => (await Service.Copy(paths, dir)) ?? [];
export const deleteEntries = (paths: string[]): Promise<void> => Service.Delete(paths);
export const revealEntry = (path: string): Promise<void> => Service.Reveal(path);

/** Replaces the directories one part of the UI wants change events for. */
export async function setWatched(owner: string, dirs: string[]): Promise<void> {
  if (isDesktop()) await Service.SetWatched(owner, dirs);
}

export async function copyText(text: string): Promise<void> {
  if (isDesktop()) await Clipboard.SetText(text);
  else await navigator.clipboard.writeText(text);
}

export async function readClipboardText(): Promise<string> {
  return isDesktop() ? Clipboard.Text() : navigator.clipboard.readText();
}
