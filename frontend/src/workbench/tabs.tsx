import { AppWindow, PictureInPicture2, X } from 'lucide-react';
import type { IDockviewHeaderActionsProps, IDockviewPanelHeaderProps } from 'dockview-react';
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

export function PanelTab({ api }: IDockviewPanelHeaderProps) {
  return <div className="wb-tab wb-tab-panel flex h-full items-center px-3 text-[11px] font-semibold tracking-wide whitespace-nowrap uppercase">{api.title}</div>;
}

/** Group actions for the active view: float it or move it into its own window. */
export function HeaderActions({ activePanel }: IDockviewHeaderActionsProps) {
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
