import { Columns2, Ellipsis, History, Pin, Plus, SquareTerminal, X } from 'lucide-react';
import { isValidElement, type ReactNode } from 'react';
import type { IDockviewHeaderActionsProps, IDockviewPanelHeaderProps } from 'dockview-react';
import type { ViewSpec } from '../shell/Workbench';
import { fileIconUrl } from '../shell/icons/fileIcons';

function CloseButton({ api, dirty }: { api: IDockviewPanelHeaderProps['api']; dirty?: boolean }) {
  return (
    <button
      type="button"
      title="Close"
      className="wb-tab-close flex size-5 items-center justify-center rounded"
      data-dirty={dirty || undefined}
      onClick={(event) => {
        event.stopPropagation();
        api.close();
      }}
    >
      {dirty ? <span className="wb-dirty-dot size-2 rounded-full" /> : <X size={13} />}
    </button>
  );
}

export function EditorTab({ api, params }: IDockviewPanelHeaderProps<ViewSpec>) {
  return (
    <div className="wb-tab flex h-full items-center gap-1.5 pr-1.5 pl-3">
      <img src={fileIconUrl(api.title ?? '')} alt="" className="size-4 shrink-0" />
      <span className={`whitespace-nowrap ${params.preview ? 'italic' : ''}`}>{api.title}</span>
      {params.pinned ? <Pin size={12} className="text-descriptionForeground mx-1" /> : <CloseButton api={api} dirty={params.dirty} />}
    </div>
  );
}

export function PanelTab({ api }: IDockviewPanelHeaderProps) {
  return <div className="wb-tab wb-tab-panel flex h-full items-center px-3 text-[11px] font-semibold tracking-wide whitespace-nowrap uppercase">{api.title}</div>;
}

export function TerminalTab({ api }: IDockviewPanelHeaderProps) {
  return (
    <div className="wb-tab flex h-full items-center gap-1.5 pr-1.5 pl-3 text-xs">
      <SquareTerminal size={13} className="text-descriptionForeground shrink-0" />
      <span className="whitespace-nowrap">{api.title}</span>
      <CloseButton api={api} />
    </div>
  );
}

const KIND_ACTIONS: Record<string, ReactNode> = {
  editor: (
    <>
      <Columns2 size={14} />
      <Ellipsis size={14} />
    </>
  ),
  terminal: (
    <>
      <Plus size={14} />
      <Ellipsis size={14} />
      <X size={14} />
    </>
  ),
  chat: (
    <>
      <Plus size={14} />
      <History size={14} />
      <Ellipsis size={14} />
    </>
  ),
};

export function HeaderActions({ activePanel }: IDockviewHeaderActionsProps) {
  const actions = (activePanel?.params as Partial<ViewSpec> | undefined)?.actions;
  if (!actions) return null;
  const content = typeof actions === 'string' ? KIND_ACTIONS[actions] : isValidElement(actions) ? actions : null;
  return <div className="text-descriptionForeground flex h-full items-center gap-2 px-2">{content}</div>;
}
