import { DockviewReact, type DockviewReadyEvent, type IDockviewPanelProps } from 'dockview-react';
import { useEffect, type ReactNode } from 'react';
import { CommandPalette } from '../commands/CommandPalette';
import { FILE_VIEW, trackFocusContext } from '../commands/context';
import { useKeybindings } from '../commands/useKeybindings';
import { AgentDiffPanel } from '../features/agent/AgentDiffPanel';
import { registerAgentCommands } from '../features/agent/commands';
import type { AgentDiffParams } from '../features/agent/diff';
import { DebugToolbar } from '../features/debug/DebugToolbar';
import { registerDebugCommands } from '../features/debug/commands';
import { startDebug } from '../features/debug/store';
import { registerEditorCommands } from '../features/editor/commands';
import { DiffPanel } from '../features/editor/DiffPanel';
import { startDocumentSync } from '../features/editor/documents';
import type { FileParams } from '../features/editor/editors';
import { FilePanel } from '../features/editor/FilePanel';
import { registerLspCommands } from '../features/lsp/commands';
import { startLsp } from '../features/lsp/manager';
import { MarkdownPreviewPanel } from '../features/markdown/MarkdownPreviewPanel';
import { QuickOpen } from '../features/search/QuickOpen';
import { registerRunCommands } from '../features/run/commands';
import { registerScmCommands } from '../features/scm/commands';
import { followWorkingTree } from '../features/scm/follow';
import { GitDiffPanel } from '../features/scm/GitDiffPanel';
import type { GitDiffParams } from '../features/scm/model';
import { startScm } from '../features/scm/store';
import { registerTerminalCommands } from '../features/terminal/commands';
import { EVENTS, onEvent } from '../services/events';
import { useLayout } from '../store/layout';
import { Kbd } from '../ui';
import { ActivityBar } from './ActivityBar';
import { registerWorkbenchCommands } from './commands';
import { Dock } from './Dock';
import { getDock, setDock } from './dockInstance';
import { ZEN_DOCKVIEW_THEME } from './dockviewTheme';
import { StatusBar } from './StatusBar';
import { Overlays } from './Overlays';
import { EditorTab, FileTab, GitDiffTab, HeaderActions, PanelTab } from './tabs';
import { Titlebar } from './Titlebar';
import { VIEWS } from './views';

function ViewHost({ params }: IDockviewPanelProps<{ viewId: string }>) {
  const zen = useLayout((s) => s.zen);
  const view = VIEWS[params.viewId];
  if (!view) return null;
  const centered = zen && view.zone === 'editor';
  return (
    <div data-view={view.id} tabIndex={-1} className="h-full outline-none">
      {centered ? (
        <div className="mx-auto h-full max-w-[880px]">
          <view.Component />
        </div>
      ) : (
        <view.Component />
      )}
    </div>
  );
}

function CenteredInZen({ children }: { children: ReactNode }) {
  const zen = useLayout((s) => s.zen);
  return zen ? <div className="mx-auto h-full max-w-[880px]">{children}</div> : children;
}

function FileHost(props: IDockviewPanelProps<FileParams>) {
  return (
    <div data-view={FILE_VIEW} tabIndex={-1} className="h-full outline-none">
      <CenteredInZen>
        <FilePanel {...props} />
      </CenteredInZen>
    </div>
  );
}

function DiffHost({ params }: IDockviewPanelProps<{ path: string }>) {
  return (
    <div data-view={FILE_VIEW} tabIndex={-1} className="h-full outline-none">
      <DiffPanel path={params.path} />
    </div>
  );
}

function GitDiffHost(props: IDockviewPanelProps<GitDiffParams>) {
  return (
    <div data-view={FILE_VIEW} tabIndex={-1} className="h-full outline-none">
      <GitDiffPanel {...props} />
    </div>
  );
}

function AgentDiffHost(props: IDockviewPanelProps<AgentDiffParams>) {
  return (
    <div data-view={FILE_VIEW} tabIndex={-1} className="h-full outline-none">
      <AgentDiffPanel {...props} />
    </div>
  );
}

function MarkdownPreviewHost(props: IDockviewPanelProps<{ path: string }>) {
  return (
    <div data-view={FILE_VIEW} tabIndex={-1} className="h-full outline-none">
      <CenteredInZen>
        <MarkdownPreviewPanel {...props} />
      </CenteredInZen>
    </div>
  );
}

const COMPONENTS = { view: ViewHost, file: FileHost, diff: DiffHost, gitdiff: GitDiffHost, agentdiff: AgentDiffHost, mdpreview: MarkdownPreviewHost };
const TAB_COMPONENTS = { editor: EditorTab, panel: PanelTab, file: FileTab, gitdiff: GitDiffTab };

export function Workbench() {
  const zen = useLayout((s) => s.zen);
  const paletteOpen = useLayout((s) => s.paletteOpen);
  const quickOpenOpen = useLayout((s) => s.quickOpenOpen);

  useKeybindings();

  useEffect(() => {
    const disposers = [
      registerWorkbenchCommands(),
      registerEditorCommands(),
      registerTerminalCommands(),
      registerScmCommands(),
      registerRunCommands(),
      registerLspCommands(),
      registerAgentCommands(),
      registerDebugCommands(),
      trackFocusContext(),
    ];
    return () => disposers.forEach((dispose) => dispose());
  }, []);

  useEffect(() => {
    startLsp();
    startScm();
    const stopDocSync = startDocumentSync();
    const stopDebug = startDebug();
    const stopFollow = followWorkingTree();
    return () => {
      stopDocSync();
      stopDebug();
      stopFollow();
    };
  }, []);

  useEffect(() => onEvent(EVENTS.viewDocked, ({ panel }) => getDock()?.redock(panel)), []);

  const onReady = (event: DockviewReadyEvent) => {
    const dock = new Dock(event.api);
    setDock(dock);
    void dock.start();
  };

  return (
    <div className={`wb relative flex h-full flex-col ${zen ? 'wb-zen' : ''}`}>
      {!zen && <Titlebar />}
      <div className="flex min-h-0 flex-1">
        {!zen && <ActivityBar />}
        <div className="min-w-0 flex-1">
          <DockviewReact theme={ZEN_DOCKVIEW_THEME} components={COMPONENTS} tabComponents={TAB_COMPONENTS} rightHeaderActionsComponent={HeaderActions} onReady={onReady} />
        </div>
      </div>
      {!zen && <StatusBar />}
      <DebugToolbar />
      {zen && (
        <div className="text-descriptionForeground pointer-events-none absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 text-xs">
          Zen Mode · <Kbd>Esc Esc</Kbd> to exit
        </div>
      )}
      {paletteOpen && <CommandPalette />}
      {quickOpenOpen && <QuickOpen />}
      <Overlays />
    </div>
  );
}
