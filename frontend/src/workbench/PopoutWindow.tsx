import { PanelTopClose } from 'lucide-react';
import { dockBack, toggleMaximiseWindow, type PopoutParams } from '../services/window';
import { VIEWS } from './views';
import { Overlays } from './Overlays';
import { WindowControls } from './WindowControls';

/** A view detached into its own window. Closing the window returns the view to the main one. */
export function PopoutWindow({ panel, title }: PopoutParams) {
  const view = VIEWS[panel];
  return (
    <div className="wb relative flex h-full flex-col">
      <div className="wb-titlebar h-titlebar relative z-30 flex shrink-0 items-center" onDoubleClick={(event) => event.target === event.currentTarget && toggleMaximiseWindow()}>
        <span className="pointer-events-none flex-1 truncate px-3 text-xs">{title}</span>
        <button type="button" title="Dock Back to Main Window" className="wb-iconbtn mr-1" onClick={() => void dockBack(panel)}>
          <PanelTopClose size={15} />
        </button>
        <WindowControls />
      </div>
      <div data-view={panel} tabIndex={-1} className="bg-sideBar-background m-2 mt-0 min-h-0 flex-1 overflow-hidden rounded-lg outline-none">
        {view && <view.Component />}
      </div>
      <Overlays />
    </div>
  );
}
