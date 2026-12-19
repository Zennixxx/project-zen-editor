import { PanelTopClose } from 'lucide-react';
import { useEffect } from 'react';
import { registerCommand } from '../commands/registry';
import { useKeybindings } from '../commands/useKeybindings';
import { flushBackups, flushDocumentSync, save, startDocumentSync, useDocs } from '../features/editor/documents';
import { FILE_PREFIX } from '../features/editor/editors';
import { DetachedFileView } from '../features/editor/FilePanel';
import { dockBack, onBeforeClose, toggleMaximiseWindow, type PopoutParams } from '../services/window';
import { Overlays } from './Overlays';
import { VIEWS } from './views';
import { WindowControls } from './WindowControls';

/** A view or editor detached into its own window. Closing the window returns it to the main one. */
export function PopoutWindow({ panel, title }: PopoutParams) {
  const isFile = panel.startsWith(FILE_PREFIX);
  const filePath = isFile ? panel.slice(FILE_PREFIX.length) : '';
  const view = isFile ? undefined : VIEWS[panel];
  const dirty = useDocs((state) => (isFile ? (state.docs[filePath]?.dirty ?? false) : false));

  useKeybindings();

  useEffect(() => {
    const stopSync = startDocumentSync();
    const disposers = [
      stopSync,
      onBeforeClose(async () => {
        if (isFile) await Promise.all([flushDocumentSync(filePath), flushBackups()]);
      }),
    ];
    if (isFile) {
      disposers.push(
        registerCommand({
          id: 'file.save',
          category: 'File',
          title: 'Save',
          run: () => save(filePath),
        }),
      );
    }
    return () => disposers.forEach((dispose) => dispose());
  }, [isFile, filePath]);

  return (
    <div className="wb relative flex h-full flex-col">
      <div className="wb-titlebar h-titlebar relative z-30 flex shrink-0 items-center" onDoubleClick={(event) => event.target === event.currentTarget && toggleMaximiseWindow()}>
        <span className="pointer-events-none flex flex-1 items-center gap-2 truncate px-3 text-xs">
          <span className="truncate">{title}</span>
          {dirty && <span className="wb-dirty-dot size-2 shrink-0 rounded-full" />}
        </span>
        <button type="button" title="Dock Back to Main Window" className="wb-iconbtn mr-1" onClick={() => void dockBack(panel)}>
          <PanelTopClose size={15} />
        </button>
        <WindowControls />
      </div>
      <div data-view={panel} tabIndex={-1} className="bg-sideBar-background m-2 mt-0 min-h-0 flex-1 overflow-hidden rounded-lg outline-none">
        {isFile ? <DetachedFileView path={filePath} /> : view && <view.Component />}
      </div>
      <Overlays />
    </div>
  );
}
