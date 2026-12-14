import type { editor as MonacoEditor } from '@codingame/monaco-vscode-editor-api';
import { gitShow } from '../../services/git';
import { diffHunks, markersOf } from '../editor/lineDiff';
import type { MonacoApi } from '../editor/loadMonaco';
import { isGitRepo, useScm } from './store';
import './quickDiff.css';

const EDIT_DELAY_MS = 250;
const GIT_DELAY_MS = 200;
const MAX_LINES = 50_000;

const lines = (text: string): string[] => text.replaceAll('\r\n', '\n').split('\n');

/** The INDEX lines to compare against: none for untracked and ignored files, empty for new ones. */
async function baseLines(path: string): Promise<string[] | null> {
  const { git, groups } = useScm.getState();
  if (!isGitRepo(git)) return null;
  const version = await gitShow(path, 'INDEX');
  if (version.binary) return null;
  if (version.exists) return lines(version.text);
  const isNew = groups.untracked.some((change) => change.path === path) || groups.staged.some((change) => change.path === path && change.status === 'A');
  return isNew ? [] : null;
}

/** Marks added, modified and deleted lines in the gutter against the index version. Returns the cleanup function. */
export function attachQuickDiff(monaco: MonacoApi, editor: MonacoEditor.IStandaloneCodeEditor, path: string): () => void {
  const model = editor.getModel();
  if (!model) return () => undefined;
  const collection = editor.createDecorationsCollection();
  let base: string[] | null = null;
  let loadId = 0;
  let editTimer: number | undefined;
  let gitTimer: number | undefined;

  const repaint = () => {
    if (!base || model.isDisposed() || model.getLineCount() > MAX_LINES) {
      collection.clear();
      return;
    }
    const current = lines(model.getValue(monaco.editor.EndOfLinePreference.LF));
    const decorations = markersOf(diffHunks(base, current), current.length).map(({ start, end, kind }) => ({
      range: new monaco.Range(start, 1, end, 1),
      options: { isWholeLine: true, linesDecorationsClassName: `zen-qd-${kind}` },
    }));
    collection.set(decorations);
  };

  const load = async () => {
    const id = ++loadId;
    try {
      const next = await baseLines(path);
      if (id !== loadId) return;
      base = next;
    } catch (error) {
      if (id !== loadId) return;
      base = null;
      console.debug('quick diff base', error);
    }
    repaint();
  };

  const onEdit = model.onDidChangeContent(() => {
    window.clearTimeout(editTimer);
    editTimer = window.setTimeout(repaint, EDIT_DELAY_MS);
  });
  const stopGit = useScm.subscribe((state, previous) => {
    if (state.git === previous.git) return;
    window.clearTimeout(gitTimer);
    gitTimer = window.setTimeout(() => void load(), GIT_DELAY_MS);
  });
  void load();

  return () => {
    loadId += 1;
    window.clearTimeout(editTimer);
    window.clearTimeout(gitTimer);
    onEdit.dispose();
    stopGit();
    collection.clear();
  };
}
