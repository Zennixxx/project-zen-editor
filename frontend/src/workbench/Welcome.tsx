import { FilePlus, FolderOpen, type LucideIcon } from 'lucide-react';
import { executeCommand } from '../commands/registry';
import { shortcutFor } from '../commands/useKeybindings';
import { folderName, openFolder, useWorkspace } from '../store/workspace';
import { Kbd } from '../ui';

const SHORTCUTS = [
  ['Command Palette', 'workbench.showCommands'],
  ['Go to File', 'workbench.quickOpen'],
  ['Toggle Sidebar', 'workbench.toggleSidebar'],
  ['Toggle Panel', 'workbench.togglePanel'],
  ['Toggle AI Agent', 'workbench.toggleAgent'],
  ['Zen Mode', 'workbench.toggleZen'],
] as const;

const START: { icon: LucideIcon; label: string; command: string; needsFolder?: boolean }[] = [
  { icon: FolderOpen, label: 'Open Folder…', command: 'file.openFolder' },
  { icon: FilePlus, label: 'New File', command: 'file.newFile', needsFolder: true },
];

function Heading({ children }: { children: string }) {
  return <h2 className="text-descriptionForeground mb-2 text-xs font-medium tracking-wide uppercase">{children}</h2>;
}

function Keys({ command }: { command: string }) {
  return (
    <span className="flex gap-1">
      {shortcutFor(command)
        ?.split(' ')
        .map((key) => (
          <Kbd key={key}>{key}</Kbd>
        ))}
    </span>
  );
}

function timeAgo(when: number): string {
  const minutes = Math.round((Date.now() - when) / 60000);
  if (minutes < 60) return minutes <= 1 ? 'just now' : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function Welcome() {
  const folder = useWorkspace((state) => state.folder);
  const recent = useWorkspace((state) => state.recent);
  return (
    <div className="bg-editor-background h-full overflow-auto">
      <div className="mx-auto max-w-2xl px-8 py-12">
        <h1 className="text-editor-foreground text-xl font-semibold">zen-editor</h1>
        <p className="text-descriptionForeground">A quiet place to write code.</p>
        <div className="mt-8 grid grid-cols-2 gap-10">
          <section>
            <Heading>Start</Heading>
            {START.filter((item) => !item.needsFolder || folder).map(({ icon: Icon, label, command }) => (
              <button
                key={label}
                type="button"
                className="hover:bg-list-hoverBackground text-textLink-foreground flex h-7 w-full items-center gap-2 rounded-md px-2 text-left"
                onClick={() => executeCommand(command)}
              >
                <Icon size={15} /> <span className="flex-1">{label}</span>
                <Keys command={command} />
              </button>
            ))}
            <div className="mt-8">
              <Heading>Shortcuts</Heading>
              {SHORTCUTS.map(([label, command]) => (
                <div key={command} className="flex h-6 items-center justify-between px-2">
                  <span>{label}</span>
                  <Keys command={command} />
                </div>
              ))}
            </div>
          </section>
          <section>
            <Heading>Recent</Heading>
            {recent.length === 0 && <p className="text-descriptionForeground px-2 text-xs">Folders you open appear here.</p>}
            {recent.map((item) => (
              <button key={item.path} type="button" className="hover:bg-list-hoverBackground block w-full rounded-md px-2 py-1 text-left" onClick={() => void openFolder(item.path)}>
                <span className="text-textLink-foreground">{folderName(item.path)}</span>
                <span className="text-descriptionForeground float-right text-xs">{timeAgo(item.openedAt)}</span>
                <span className="text-descriptionForeground text-2xs block truncate font-mono">{item.path}</span>
              </button>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}
