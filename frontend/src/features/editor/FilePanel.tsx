import type { editor as MonacoEditor } from '@codingame/monaco-vscode-editor-api';
import type { IDockviewPanelProps } from 'dockview-react';
import { FileWarning } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Encoding, readImage } from '../../services/files';
import { useThemeSettings } from '../../store/settings';
import { EDITOR_METRICS } from '../../theme/editorMetrics';
import { CODE_FONT_STACK } from '../../theme/fonts';
import { Button, EmptyState, Spinner } from '../../ui';
import { clearActiveEditor, setActiveCodeEditor, updateActiveEditor } from './activeEditor';
import { editorBlurred, enableFullMode, ensureLoaded, modelOf, release, reopenWithEncoding, retain, useDocs, type DocMeta } from './documents';
import { Banner, ConflictBanner } from './Banner';
import { consumeKeepFocus, onReveal, takeReveal, type FileParams } from './editors';
import { startMonaco, type MonacoApi } from './loadMonaco';
import { attachQuickDiff } from '../scm/quickDiff';
import { setViewState, viewStateOf } from './session';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function useVisible(api: IDockviewPanelProps['api']): boolean {
  const [visible, setVisible] = useState(api.isVisible);
  useEffect(() => {
    const subscription = api.onDidVisibilityChange((event) => setVisible(event.isVisible));
    return () => subscription.dispose();
  }, [api]);
  return visible;
}

export function statusOf(editor: MonacoEditor.IStandaloneCodeEditor) {
  const position = editor.getPosition();
  const selection = editor.getSelection();
  const model = editor.getModel();
  const options = model?.getOptions();
  return {
    line: position?.lineNumber ?? 1,
    column: position?.column ?? 1,
    selected: selection && model ? model.getValueLengthInRange(selection) : 0,
    language: model?.getLanguageId() ?? '',
    tabSize: options?.tabSize ?? 4,
    insertSpaces: options?.insertSpaces ?? true,
  };
}

function applyReveal(monaco: MonacoApi, editor: MonacoEditor.IStandaloneCodeEditor, panelId: string): void {
  const request = takeReveal(panelId);
  if (!request) return;
  if (request.position) {
    const { line, column, length } = request.position;
    const range = new monaco.Range(line, column, line, column + length);
    editor.setSelection(range);
    editor.revealRangeInCenterIfOutsideViewport(range);
  }
  if (request.focus) editor.focus();
}

function TextEditor({ api, path, large }: { api: IDockviewPanelProps['api']; path: string; large: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const editorRef = useRef<MonacoEditor.IStandaloneCodeEditor | null>(null);
  const { codeSize, ligatures } = useThemeSettings();

  useEffect(() => {
    let cancelled = false;
    let dispose = () => undefined as void;
    void startMonaco().then(async (monaco) => {
      if (cancelled || !host.current) return;
      await document.fonts.load(`${codeSize}px 'JetBrains Mono Variable'`);
      const model = modelOf(path);
      if (cancelled || !host.current || !model) return;
      const editor = monaco.editor.create(host.current, {
        model,
        automaticLayout: true,
        fontFamily: CODE_FONT_STACK,
        fontSize: codeSize,
        fontLigatures: ligatures,
        lineHeight: EDITOR_METRICS.lineHeight,
        glyphMargin: true,
        lineNumbersMinChars: 3,
        fixedOverflowWidgets: true,
        scrollBeyondLastLine: false,
        minimap: { enabled: !large, maxColumn: EDITOR_METRICS.minimapWidth },
        folding: !large,
        links: !large,
        occurrencesHighlight: large ? 'off' : 'singleFile',
        wordBasedSuggestions: large ? 'off' : 'currentDocument',
        quickSuggestions: !large,
        matchBrackets: large ? 'never' : 'always',
      });
      editorRef.current = editor;
      const saved = viewStateOf(path);
      if (saved) editor.restoreViewState(saved);

      const stopQuickDiff = large ? () => undefined : attachQuickDiff(monaco, editor, path);
      const activate = () => setActiveCodeEditor(api.id, path, editor, statusOf(editor));
      const refresh = () => updateActiveEditor(api.id, statusOf(editor));
      const subscriptions = [
        editor.onDidFocusEditorWidget(activate),
        editor.onDidBlurEditorWidget(() => editorBlurred(path)),
        editor.onDidChangeCursorSelection(refresh),
        editor.onDidChangeModelLanguage(refresh),
        editor.onDidChangeModelOptions(refresh),
        api.onDidActiveChange((event) => {
          if (event.isActive) {
            activate();
            if (!consumeKeepFocus(api.id)) editor.focus();
          }
        }),
      ];
      const stopReveal = onReveal((panelId) => {
        if (panelId === api.id) applyReveal(monaco, editor, panelId);
      });
      if (api.isActive) {
        activate();
        if (!consumeKeepFocus(api.id)) editor.focus();
      }
      applyReveal(monaco, editor, api.id);

      dispose = () => {
        setViewState(path, editor.saveViewState());
        stopReveal();
        stopQuickDiff();
        subscriptions.forEach((subscription) => subscription.dispose());
        clearActiveEditor(api.id);
        editor.dispose();
        editorRef.current = null;
      };
    });
    return () => {
      cancelled = true;
      dispose();
    };
    // Font options apply live below; rebuilding the editor would lose its state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, path, large]);

  useEffect(() => {
    editorRef.current?.updateOptions({ fontSize: codeSize, fontLigatures: ligatures });
  }, [codeSize, ligatures]);

  return <div ref={host} className="min-h-0 flex-1" />;
}

function BinaryPage({ meta }: { meta: DocMeta }) {
  return (
    <div className="bg-editor-background flex h-full items-center justify-center">
      <EmptyState
        icon={<FileWarning size={32} />}
        title="Binary file"
        description="This file is not displayed in the text editor because it is binary or uses an unsupported encoding."
        actions={<Button onClick={() => void reopenWithEncoding(meta.path, Encoding.Windows1251)}>Open Anyway</Button>}
      />
    </div>
  );
}

const MIME: Record<string, string> = { jpg: 'jpeg', jpeg: 'jpeg', png: 'png', gif: 'gif', webp: 'webp', bmp: 'bmp', ico: 'x-icon', avif: 'avif' };

function ImagePage({ api, meta }: { api: IDockviewPanelProps['api']; meta: DocMeta }) {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const subtype = MIME[meta.path.split('.').pop()?.toLowerCase() ?? ''] ?? 'png';
    readImage(meta.path)
      .then((data) => {
        if (!cancelled) setSource(`data:image/${subtype};base64,${data}`);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(String(reason).replace(/^Error: /, ''));
      });
    return () => {
      cancelled = true;
    };
  }, [meta.path, meta.revision]);

  useReportNote(api, meta.path, note);

  if (error) return <EmptyState title="Cannot preview this image" description={error} />;
  return (
    <div className="wb-checker flex h-full items-center justify-center overflow-auto">
      {source && (
        <img
          src={source}
          alt={meta.path}
          className="max-h-full max-w-full object-contain"
          onLoad={(event) => setNote(`${event.currentTarget.naturalWidth} × ${event.currentTarget.naturalHeight} · ${formatBytes(meta.size)}`)}
        />
      )}
    </div>
  );
}

/** Shows `note` in the status bar while this panel is active. */
function useReportNote(api: IDockviewPanelProps['api'], path: string, note: string | null): void {
  useEffect(() => {
    if (note === null) return;
    const report = () => {
      setActiveCodeEditor(api.id, path, null, { note });
    };
    if (api.isActive) report();
    const subscription = api.onDidActiveChange((event) => {
      if (event.isActive) report();
    });
    return () => {
      subscription.dispose();
      clearActiveEditor(api.id);
    };
  }, [api, path, note]);
}

function BinaryWithNote({ api, meta }: { api: IDockviewPanelProps['api']; meta: DocMeta }) {
  useReportNote(api, meta.path, formatBytes(meta.size));
  return <BinaryPage meta={meta} />;
}

function Text({ api, meta }: { api: IDockviewPanelProps['api']; meta: DocMeta }) {
  const { path } = meta;
  return (
    <div className="bg-editor-background flex h-full flex-col">
      {meta.conflict && <ConflictBanner path={path} />}
      {meta.deleted && <Banner tone="warning">This file no longer exists on disk. Saving will create it again.</Banner>}
      {meta.large && (
        <Banner
          tone="warning"
          actions={
            <Button variant="ghost" className="h-6" onClick={() => void enableFullMode(path)}>
              Enable anyway
            </Button>
          }
        >
          This file is {formatBytes(meta.size)}. Highlighting, minimap, folding and language features are turned off.
        </Banner>
      )}
      <TextEditor api={api} path={path} large={meta.large} />
    </div>
  );
}

export function FilePanel({ api, params }: IDockviewPanelProps<FileParams>) {
  const { path } = params;
  const meta = useDocs((state) => state.docs[path]);
  const visible = useVisible(api);

  useEffect(() => {
    retain(path);
    return () => release(path);
  }, [path]);

  // Hidden tabs hold no editor widget, so a session with many tabs stays light.
  useEffect(() => {
    if (visible) void ensureLoaded(path);
  }, [visible, path]);

  if (!visible) return null;
  if (!meta || meta.status === 'loading') {
    return (
      <div className="bg-editor-background flex h-full items-center justify-center">
        <Spinner size={18} />
      </div>
    );
  }
  if (meta.status === 'error') return <EmptyState title="Cannot open this file" description={meta.error} />;
  if (meta.kind === 'image') return <ImagePage api={api} meta={meta} />;
  if (meta.kind === 'binary') return <BinaryWithNote api={api} meta={meta} />;
  if (meta.kind === 'tooLarge') return <EmptyState title="File too large" description={`This file is ${formatBytes(meta.size)}, more than the editor can open.`} />;
  return <Text api={api} meta={meta} />;
}
