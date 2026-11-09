import type { editor as MonacoEditor } from '@codingame/monaco-vscode-editor-api';
import { create } from 'zustand';

export interface ActiveEditorState {
  panelId: string | null;
  path: string | null;
  line: number;
  column: number;
  selected: number;
  language: string;
  tabSize: number;
  insertSpaces: boolean;
  /** Replaces the text items for image and binary views. */
  note: string | null;
}

const EMPTY: ActiveEditorState = { panelId: null, path: null, line: 1, column: 1, selected: 0, language: '', tabSize: 4, insertSpaces: true, note: null };

export const useActiveEditor = create<ActiveEditorState>(() => EMPTY);

let instance: MonacoEditor.IStandaloneCodeEditor | null = null;

export const activeCodeEditor = (): MonacoEditor.IStandaloneCodeEditor | null => instance;

/** Reports the editor that the status bar and editor commands act on. */
export function setActiveCodeEditor(panelId: string, path: string, editor: MonacoEditor.IStandaloneCodeEditor | null, state: Partial<ActiveEditorState>): void {
  instance = editor;
  useActiveEditor.setState({ ...EMPTY, panelId, path, ...state });
}

export function updateActiveEditor(panelId: string, state: Partial<ActiveEditorState>): void {
  if (useActiveEditor.getState().panelId === panelId) useActiveEditor.setState(state);
}

export function clearActiveEditor(panelId: string): void {
  if (useActiveEditor.getState().panelId !== panelId) return;
  instance = null;
  useActiveEditor.setState(EMPTY);
}

/** Runs a built-in Monaco action on the focused editor. */
export function runEditorAction(id: string): void {
  instance?.focus();
  void instance?.getAction(id)?.run();
}
