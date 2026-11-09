import type { editor as MonacoEditor } from '@codingame/monaco-vscode-editor-api';
import { loadSession, saveSession } from '../../services/workspace';

interface Session {
  viewStates: Record<string, MonacoEditor.ICodeEditorViewState>;
  recentFiles: string[];
}

const SAVE_DELAY_MS = 500;
const MAX_RECENT_FILES = 30;

let session: Session = { viewStates: {}, recentFiles: [] };
let timer: number | undefined;

export async function initSession(): Promise<void> {
  try {
    const text = await loadSession();
    if (text) session = { ...session, ...(JSON.parse(text) as Partial<Session>) };
  } catch (error) {
    console.error('load session', error);
  }
}

function schedule(): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => void flushSession(), SAVE_DELAY_MS);
}

export async function flushSession(): Promise<void> {
  window.clearTimeout(timer);
  await saveSession(JSON.stringify(session)).catch((error: unknown) => console.error('save session', error));
}

export const viewStateOf = (path: string): MonacoEditor.ICodeEditorViewState | undefined => session.viewStates[path];

export function setViewState(path: string, state: MonacoEditor.ICodeEditorViewState | null): void {
  if (state) session.viewStates[path] = state;
  else delete session.viewStates[path];
  schedule();
}

/** View state only matters for files that may reopen, so closed tabs drop theirs. */
export function pruneViewStates(open: ReadonlySet<string>): void {
  session.viewStates = Object.fromEntries(Object.entries(session.viewStates).filter(([path]) => open.has(path)));
  schedule();
}

export function recentFiles(): string[] {
  return session.recentFiles;
}

export function rememberFile(path: string): void {
  session.recentFiles = [path, ...session.recentFiles.filter((other) => other !== path)].slice(0, MAX_RECENT_FILES);
  schedule();
}

export function forgetFile(path: string): void {
  session.recentFiles = session.recentFiles.filter((other) => other !== path);
  schedule();
}
