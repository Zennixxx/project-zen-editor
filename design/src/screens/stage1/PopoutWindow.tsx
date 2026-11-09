import { Minus, PanelTopClose, Square, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ScreenProps } from '../../app/screen';
import { ChatPanel } from '../../panels/ChatPanel';
import { TerminalPanel } from '../../panels/TerminalPanel';
import { outputView, problemsView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

function Popout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="wb bg-canvas-background border-editorWidget-border shadow-popout absolute top-16 right-14 flex h-[500px] w-[620px] flex-col overflow-hidden rounded-lg border">
      <div className="wb-titlebar flex h-9 shrink-0 items-center">
        <span className="flex-1 truncate pl-3 text-xs">{title} — orders-service</span>
        <button type="button" title="Dock back to main window" className="wb-iconbtn">
          <PanelTopClose size={15} />
        </button>
        <div className="flex h-full">
          <button type="button" title="Minimize" className="wb-winctl">
            <Minus size={14} />
          </button>
          <button type="button" title="Maximize" className="wb-winctl">
            <Square size={11} />
          </button>
          <button type="button" title="Close" className="wb-winctl wb-winctl-close">
            <X size={15} />
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 px-2 pb-2">
        <div className="h-full overflow-hidden rounded-lg">{children}</div>
      </div>
    </div>
  );
}

export function PopoutWindow({ state }: ScreenProps) {
  const chat = state === 'chat';
  return (
    <Workbench
      layout={chat ? { agent: false } : undefined}
      panel={chat ? undefined : [problemsView(), outputView()]}
      overlay={<Popout title={chat ? 'Agent' : 'Terminal'}>{chat ? <ChatPanel /> : <TerminalPanel />}</Popout>}
    />
  );
}
