import { AppWindow, BookOpen, Columns2, Pin, PictureInPicture2, X } from 'lucide-react';
import type { IDockviewHeaderActionsProps, IDockviewPanelHeaderProps } from 'dockview-react';
import { useDocs } from '../features/editor/documents';
import { closePanel, FILE_PREFIX, makePermanent, openMarkdownPreview, showTabMenu, splitActive, type FileParams } from '../features/editor/editors';
import { baseName } from '../features/explorer/store';
import { isMarkdownPath } from '../features/markdown/MarkdownPreviewPanel';
import { RunButton } from '../features/run/RunButton';
import type { GitDiffParams } from '../features/scm/model';
import { fileIconUrl } from '../icons/fileIcons';
import { cn } from '../ui';
import { getDock } from './dockInstance';
import { VIEWS } from './views';

export function EditorTab({ api }: IDockviewPanelHeaderProps) {
  return (
    <div className="wb-tab flex h-full items-center gap-1.5 pr-1.5 pl-3">
      <span className="whitespace-nowrap">{api.title}</span>
      <button
        type="button"
        title="Close"
        className="wb-tab-close flex size-5 items-center justify-center rounded"
        onClick={(event) => {
          event.stopPropagation();
          api.close();
        }}
      >
        <X size={13} />
      </button>
    </div>
  );
}

export function FileTab({ api, params }: IDockviewPanelHeaderProps<FileParams>) {
  const dirty = useDocs((state) => state.docs[params.path]?.dirty ?? false);
  const deleted = useDocs((state) => state.docs[params.path]?.deleted ?? false);
  const panel = () => getDock()?.api.getPanel(api.id);

  return (
    <div
      className="wb-tab flex h-full items-center gap-1.5 pr-1.5 pl-3"
      title={params.path}
      onDoubleClick={() => {
        const current = panel();
        if (current) makePermanent(current);
      }}
      onAuxClick={(event) => {
        const current = panel();
        if (event.button === 1 && current) void closePanel(current);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        const current = panel();
        if (current) showTabMenu(current, event.clientX, event.clientY);
      }}
    >
      <img src={fileIconUrl(api.title ?? '')} alt="" className="size-4 shrink-0" />
      <span className={cn('whitespace-nowrap', params.preview && 'italic', deleted && 'line-through')}>{api.title}</span>
      {params.pinned ? (
        <Pin size={12} className="text-descriptionForeground mx-1" />
      ) : (
        <button
          type="button"
          title="Close"
          className="wb-tab-close flex size-5 items-center justify-center rounded"
          data-dirty={dirty || undefined}
          onClick={(event) => {
            event.stopPropagation();
            const current = panel();
            if (current) void closePanel(current);
          }}
        >
          {dirty ? <span className="wb-dirty-dot size-2 rounded-full" /> : <X size={13} />}
        </button>
      )}
    </div>
  );
}

/** Tab of a git diff: italic while it is a preview that the next click replaces. */
export function GitDiffTab({ api, params }: IDockviewPanelHeaderProps<GitDiffParams>) {
  return (
    <div className="wb-tab flex h-full items-center gap-1.5 pr-1.5 pl-3" title={params.path} onDoubleClick={() => api.updateParameters({ preview: false })}>
      <img src={fileIconUrl(baseName(params.path))} alt="" className="size-4 shrink-0" />
      <span className={cn('whitespace-nowrap', params.preview && 'italic')}>{api.title}</span>
      <button
        type="button"
        title="Close"
        className="wb-tab-close flex size-5 items-center justify-center rounded"
        onClick={(event) => {
          event.stopPropagation();
          api.close();
        }}
      >
        <X size={13} />
      </button>
    </div>
  );
}

export function PanelTab({ api }: IDockviewPanelHeaderProps) {
  return <div className="wb-tab wb-tab-panel flex h-full items-center px-3 text-[11px] font-semibold tracking-wide whitespace-nowrap uppercase">{api.title}</div>;
}

/** Group actions for the active view: float it or move it into its own window. */
export function HeaderActions({ activePanel }: IDockviewHeaderActionsProps) {
  if (activePanel?.id.startsWith(FILE_PREFIX)) {
    const filePath = (activePanel.params as FileParams).path;
    return (
      <div className="text-descriptionForeground flex h-full items-center gap-1 px-2">
        {isMarkdownPath(filePath) && (
          <button
            type="button"
            title="Open Preview to the Side (Ctrl+K V)"
            className="wb-iconbtn"
            onClick={() => openMarkdownPreview(filePath, true)}
          >
            <BookOpen size={14} />
          </button>
        )}
        <RunButton path={filePath} />
        <button
          type="button"
          title="Split Editor Right"
          className="wb-iconbtn"
          onClick={() => {
            activePanel.api.setActive();
            splitActive();
          }}
        >
          <Columns2 size={14} />
        </button>
        <button type="button" title="Move into New Window" className="wb-iconbtn" onClick={() => void getDock()?.detach(activePanel.id)}>
          <AppWindow size={14} />
        </button>
      </div>
    );
  }
  const view = activePanel ? VIEWS[activePanel.id] : undefined;
  if (!view?.detachable || !activePanel) return null;
  return (
    <div className="text-descriptionForeground flex h-full items-center gap-1 px-2">
      <button type="button" title="Float" className="wb-iconbtn" onClick={() => getDock()?.float(activePanel.id)}>
        <PictureInPicture2 size={14} />
      </button>
      <button type="button" title="Move into New Window" className="wb-iconbtn" onClick={() => void getDock()?.detach(activePanel.id)}>
        <AppWindow size={14} />
      </button>
    </div>
  );
}
