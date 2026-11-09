import { shortcutFor } from '../commands/useKeybindings';
import { Kbd } from '../ui';

const SHORTCUTS = [
  ['Command Palette', 'workbench.showCommands'],
  ['Toggle Sidebar', 'workbench.toggleSidebar'],
  ['Toggle Panel', 'workbench.togglePanel'],
  ['Toggle AI Agent', 'workbench.toggleAgent'],
  ['Zen Mode', 'workbench.toggleZen'],
] as const;

export function Welcome() {
  return (
    <div className="bg-editor-background flex h-full flex-col items-center justify-center gap-4">
      <div className="text-editor-foreground text-xl font-semibold">zen-editor</div>
      <div className="grid grid-cols-[auto_auto] items-center gap-x-6 gap-y-2">
        {SHORTCUTS.map(([label, command]) => (
          <div key={command} className="contents">
            <span className="text-descriptionForeground text-right">{label}</span>
            <span className="flex gap-1">
              {shortcutFor(command)
                ?.split(' ')
                .map((key) => (
                  <Kbd key={key}>{key}</Kbd>
                ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
