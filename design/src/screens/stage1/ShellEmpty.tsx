import type { ScreenProps } from '../../app/screen';
import { EmptyChat } from '../../panels/chat/EmptyChat';
import { NoFolderExplorer } from '../../panels/Explorer';
import { agentView, sidebarView, terminalView } from '../../panels/views';
import { SHELL_LINES } from '../../mock/terminal';
import { NO_FOLDER_STATUS } from '../../shell/StatusBar';
import { Workbench } from '../../shell/Workbench';
import { Kbd } from '../../ui';

const HINTS = [
  ['Show All Commands', 'Ctrl+Shift+P'],
  ['Open Folder', 'Ctrl+K Ctrl+O'],
  ['New Terminal', 'Ctrl+Shift+`'],
  ['New Agent Chat', 'Ctrl+L'],
];

function Watermark() {
  return (
    <div className="bg-editor-background flex h-full flex-col items-center justify-center gap-2">
      {HINTS.map(([label, keys]) => (
        <div key={label} className="text-descriptionForeground grid w-72 grid-cols-2 items-center gap-4">
          <span className="text-right">{label}</span>
          <span className="flex gap-1">
            {keys?.split(' ').map((key) => (
              <Kbd key={key}>{key}</Kbd>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function ShellEmpty({ state }: ScreenProps) {
  return (
    <Workbench
      layout={{
        sidebar: state === 'sidebar-right' ? 'right' : 'left',
        panel: state === 'panel-right' ? 'right' : 'bottom',
        agent: state !== 'agent-closed',
        sidebarOpen: true,
        panelOpen: true,
        zen: false,
      }}
      sidebar={sidebarView('Explorer', <NoFolderExplorer />)}
      editors={[[{ id: 'empty', title: '', node: <Watermark />, hideHeader: true }]]}
      panel={[terminalView({ lines: SHELL_LINES('PS C:\\Users\\Pavel> ') })]}
      agent={agentView(<EmptyChat />)}
      titlebar={{ project: 'zen-editor' }}
      status={NO_FOLDER_STATUS}
    />
  );
}
