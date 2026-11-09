import { FilePlus, FolderOpen, GitBranch, type LucideIcon } from 'lucide-react';
import { NoFolderExplorer } from '../../panels/Explorer';
import { EmptyChat } from '../../panels/chat/EmptyChat';
import { agentView, sidebarView } from '../../panels/views';
import { RECENT_WORKSPACES } from '../../mock/workspace';
import { NO_FOLDER_STATUS } from '../../shell/StatusBar';
import { Workbench } from '../../shell/Workbench';
import { Kbd } from '../../ui';

const START: { icon: LucideIcon; label: string; keys: string }[] = [
  { icon: FolderOpen, label: 'Open Folder…', keys: 'Ctrl+K Ctrl+O' },
  { icon: FilePlus, label: 'New File', keys: 'Ctrl+N' },
  { icon: GitBranch, label: 'Clone Repository…', keys: '' },
];

const SHORTCUTS = [
  ['Command Palette', 'Ctrl+Shift+P'],
  ['Quick Open', 'Ctrl+P'],
  ['Toggle Terminal', 'Ctrl+`'],
  ['Agent Chat', 'Ctrl+L'],
  ['Settings', 'Ctrl+,'],
];

function Heading({ children }: { children: string }) {
  return <h2 className="text-descriptionForeground mb-2 text-xs font-medium tracking-wide uppercase">{children}</h2>;
}

function WelcomePage() {
  return (
    <div className="bg-editor-background h-full overflow-auto">
      <div className="mx-auto max-w-2xl px-8 py-12">
        <h1 className="text-xl font-semibold">zen-editor</h1>
        <p className="text-descriptionForeground">A quiet place to write code.</p>
        <div className="mt-8 grid grid-cols-2 gap-10">
          <section>
            <Heading>Start</Heading>
            {START.map(({ icon: Icon, label, keys }) => (
              <a key={label} className="hover:bg-list-hoverBackground text-textLink-foreground flex h-7 items-center gap-2 rounded-md px-2">
                <Icon size={15} /> <span className="flex-1">{label}</span>
                {keys && <Kbd>{keys}</Kbd>}
              </a>
            ))}
            <div className="mt-8">
              <Heading>Shortcuts</Heading>
              {SHORTCUTS.map(([label, keys]) => (
                <div key={label} className="flex h-6 items-center justify-between px-2">
                  <span>{label}</span>
                  <Kbd>{keys}</Kbd>
                </div>
              ))}
            </div>
          </section>
          <section>
            <Heading>Recent</Heading>
            {RECENT_WORKSPACES.map((w) => (
              <a key={w.path} className="hover:bg-list-hoverBackground block rounded-md px-2 py-1">
                <span className="text-textLink-foreground">{w.name}</span>
                <span className="text-descriptionForeground float-right text-xs">{w.when}</span>
                <span className="text-descriptionForeground block truncate font-mono text-2xs">{w.path}</span>
              </a>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}

export function Welcome() {
  return (
    <Workbench
      sidebar={sidebarView('Explorer', <NoFolderExplorer />)}
      editors={[[{ id: 'welcome', title: 'Welcome', node: <WelcomePage />, actions: 'editor' }]]}
      panel={null}
      agent={agentView(<EmptyChat />)}
      titlebar={{ project: 'zen-editor' }}
      status={NO_FOLDER_STATUS}
    />
  );
}
