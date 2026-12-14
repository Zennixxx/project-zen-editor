import type { editor as MonacoEditor } from '@codingame/monaco-vscode-editor-api';
import type { IDockviewPanelProps } from 'dockview-react';
import { Columns2, FileText, Rows2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { gitShow, type Revision } from '../../services/git';
import { useThemeSettings } from '../../store/settings';
import { EmptyState, IconButton, Segmented } from '../../ui';
import { clearActiveEditor, setActiveCodeEditor, updateActiveEditor } from '../editor/activeEditor';
import { diffEditorOptions } from '../editor/diffOptions';
import { ensureLoaded, modelOf, release, retain, useDocs } from '../editor/documents';
import { openFile } from '../editor/editors';
import { statusOf } from '../editor/FilePanel';
import { startMonaco } from '../editor/loadMonaco';
import { countLines, type GitDiffParams } from './model';
import { useScm, type DiffMode } from './store';

const REFRESH_DELAY_MS = 150;

interface Sides {
  original: string;
  /** Null when the right side is the working file itself. */
  modified: string | null;
}

class Unsupported extends Error {}

async function read(path: string, rev: Revision): Promise<string> {
  const version = await gitShow(path, rev);
  if (version.binary) throw new Unsupported('This file is binary, so there is no text diff to show.');
  return version.exists ? version.text : '';
}

function loadSides({ path, origPath, group, status }: GitDiffParams): Promise<Sides> {
  if (group === 'staged') return Promise.all([read(origPath ?? path, 'HEAD'), read(path, 'INDEX')]).then(([original, modified]) => ({ original, modified }));
  const modified = status === 'D' ? '' : null;
  if (group === 'untracked') return Promise.resolve({ original: '', modified });
  return read(path, 'INDEX').then((original) => ({ original, modified }));
}

const lf = (text: string): string => text.replaceAll('\r\n', '\n');

function Label({ params }: { params: GitDiffParams }) {
  const mono = (text: string) => <span className="font-mono">{text}</span>;
  if (params.group === 'staged')
    return (
      <>
        {mono('HEAD')} ↔ {mono('Index')}
      </>
    );
  if (params.group === 'untracked') return <>New file ↔ {mono('Working Tree')}</>;
  return (
    <>
      {mono('Index')} ↔ {mono('Working Tree')}
    </>
  );
}

/** Diff of one change: HEAD against the index, or the index against the working file. */
export function GitDiffPanel({ api, params }: IDockviewPanelProps<GitDiffParams>) {
  const { path, group, status, origPath } = params;
  const working = group !== 'staged' && status !== 'D';
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<MonacoEditor.IStandaloneDiffEditor | null>(null);
  const owned = useRef<{ original: MonacoEditor.ITextModel; modified: MonacoEditor.ITextModel | null } | null>(null);
  const { codeSize } = useThemeSettings();
  const mode = useScm((state) => state.diffMode);
  const [error, setError] = useState('');
  const [stats, setStats] = useState({ added: 0, removed: 0 });
  const docKind = useDocs((state) => (working ? state.docs[path]?.kind : undefined));

  useEffect(() => {
    let cancelled = false;
    let dispose = () => undefined as void;
    if (working) retain(path);
    void (async () => {
      try {
        const [monaco, sides] = await Promise.all([startMonaco(), loadSides({ path, origPath, group, status })]);
        let modifiedModel: MonacoEditor.ITextModel | null = null;
        if (working) {
          await ensureLoaded(path);
          const info = useDocs.getState().docs[path];
          if (info?.status === 'error') throw new Error(info.error);
          if (info && info.kind !== 'text') throw new Unsupported('This file cannot be shown as text.');
          modifiedModel = modelOf(path);
          if (!modifiedModel) throw new Error('The file is not available.');
        }
        if (cancelled || !host.current) return;
        const uri = (side: string) => monaco.Uri.file(path).with({ scheme: 'zen-git', query: `${api.id}:${side}` });
        const original = monaco.editor.createModel(sides.original, undefined, uri('original'));
        const readOnlyModified = modifiedModel ? null : monaco.editor.createModel(sides.modified ?? '', undefined, uri('modified'));
        const modified = modifiedModel ?? readOnlyModified;
        if (!modified) return;
        const editor = monaco.editor.createDiffEditor(host.current, {
          ...diffEditorOptions(codeSize),
          renderSideBySide: mode === 'side',
          useInlineViewWhenSpaceIsLimited: false,
          readOnly: !working,
        });
        editor.setModel({ original, modified });
        editorRef.current = editor;
        owned.current = { original, modified: readOnlyModified };

        const modifiedEditor = editor.getModifiedEditor();
        const subscriptions = [editor.onDidUpdateDiff(() => setStats(countLines(editor.getLineChanges())))];
        if (working) {
          const activate = () => setActiveCodeEditor(api.id, path, modifiedEditor, statusOf(modifiedEditor));
          subscriptions.push(
            modifiedEditor.onDidFocusEditorWidget(activate),
            modifiedEditor.onDidChangeCursorSelection(() => updateActiveEditor(api.id, statusOf(modifiedEditor))),
          );
        }
        dispose = () => {
          subscriptions.forEach((subscription) => subscription.dispose());
          clearActiveEditor(api.id);
          editor.dispose();
          original.dispose();
          readOnlyModified?.dispose();
          editorRef.current = null;
          owned.current = null;
        };
      } catch (reason) {
        if (!cancelled) setError(String(reason).replace(/^Error: /, ''));
      }
    })();
    return () => {
      cancelled = true;
      dispose();
      if (working) release(path);
    };
    // Font size and layout mode apply live below; rebuilding the editor would lose its scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, path, origPath, group, status, working]);

  // The index and HEAD move under an open diff when something is staged or committed.
  useEffect(() => {
    let timer: number | undefined;
    const refresh = async () => {
      try {
        const sides = await loadSides({ path, origPath, group, status });
        const models = owned.current;
        if (!models) return;
        if (lf(models.original.getValue()) !== lf(sides.original)) models.original.setValue(sides.original);
        if (models.modified && sides.modified !== null && lf(models.modified.getValue()) !== lf(sides.modified)) models.modified.setValue(sides.modified);
      } catch (reason) {
        console.warn('refresh diff', reason);
      }
    };
    const unsubscribe = useScm.subscribe((state, previous) => {
      if (state.git === previous.git) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refresh(), REFRESH_DELAY_MS);
    });
    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, [path, origPath, group, status]);

  useEffect(() => {
    editorRef.current?.updateOptions({ renderSideBySide: mode === 'side' });
  }, [mode]);

  useEffect(() => {
    editorRef.current?.updateOptions({ fontSize: codeSize });
  }, [codeSize]);

  const problem = error || (docKind && docKind !== 'text' ? 'This file cannot be shown as text.' : '');
  if (problem) return <EmptyState title="Cannot show this diff" description={problem} />;

  return (
    <div className="bg-editor-background flex h-full flex-col">
      <div className="text-descriptionForeground flex h-8 shrink-0 items-center justify-between px-3 text-xs">
        <span className="truncate">
          <Label params={params} />
        </span>
        <span className="flex shrink-0 items-center gap-3">
          <span>
            <span className="text-gitDecoration-addedResourceForeground">+{stats.added}</span> <span className="text-gitDecoration-deletedResourceForeground">−{stats.removed}</span>
          </span>
          {status !== 'D' && (
            <IconButton label="Open File" size="sm" onClick={() => void openFile(path)}>
              <FileText size={14} />
            </IconButton>
          )}
          <Segmented<DiffMode>
            key={mode}
            value={mode}
            onChange={(next) => useScm.setState({ diffMode: next })}
            options={[
              { value: 'side', label: <Columns2 size={13} />, title: 'Side by side' },
              { value: 'inline', label: <Rows2 size={13} />, title: 'Inline' },
            ]}
          />
        </span>
      </div>
      <div ref={host} className="min-h-0 flex-1" />
    </div>
  );
}
