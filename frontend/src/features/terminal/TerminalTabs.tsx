import { ChevronDown, Columns2, Plus, SquareTerminal, Trash2, X } from 'lucide-react';
import type { MouseEvent } from 'react';
import { shortcutFor } from '../../commands/useKeybindings';
import type { Info } from '../../services/terminal';
import { currentConfig } from '../../store/config';
import { openContextMenu } from '../../store/overlays';
import { cn, IconButton, InlineRenameInput, type MenuEntry } from '../../ui';
import { availableShells, selectDefaultShell } from './commands';
import { activateSession, activeSession, cancelRename, commitRename, killSession, newTerminal, openFind, splitTerminal, startRename, useTerminals } from './store';

function sessionMenu(session: Info): MenuEntry[] {
  return [
    { label: 'Rename…', shortcut: shortcutFor('terminal.rename'), onSelect: () => startRename(session.id) },
    { label: 'Split Terminal', shortcut: shortcutFor('terminal.split'), onSelect: () => void splitTerminal() },
    { label: 'Find', shortcut: shortcutFor('terminal.find'), onSelect: () => openFind(session.id) },
    { type: 'separator' },
    { label: 'Kill Terminal', danger: true, onSelect: () => void killSession(session.id) },
  ];
}

async function openShellMenu(event: MouseEvent<HTMLButtonElement>): Promise<void> {
  const rect = event.currentTarget.getBoundingClientRect();
  const shells = await availableShells();
  const current = currentConfig().terminalDefaultShell || shells[0]?.id;
  openContextMenu(rect.left, rect.bottom + 4, [
    ...shells.map((shell): MenuEntry => ({
      label: shell.name,
      checked: shell.id === current,
      shortcut: shell.id === current ? 'Default' : undefined,
      onSelect: () => void newTerminal({ shellId: shell.id }),
    })),
    { type: 'separator' },
    { label: 'Split Terminal', shortcut: shortcutFor('terminal.split'), onSelect: () => void splitTerminal() },
    { label: 'Select Default Profile…', onSelect: () => void selectDefaultShell() },
  ]);
}

function Tab({ session, active, grouped }: { session: Info; active: boolean; grouped: boolean }) {
  const renaming = useTerminals((state) => state.renaming === session.id);
  return (
    <div
      role="tab"
      aria-selected={active}
      data-active={active || undefined}
      title={`${session.title} · ${session.cwd}`}
      className={cn(
        'zen-term-tab group/tab flex h-full shrink-0 cursor-default items-center gap-1.5 pr-1.5 pl-3 text-xs select-none',
        active ? 'bg-tab-activeBackground text-tab-activeForeground' : 'text-tab-inactiveForeground hover:bg-tab-hoverBackground',
        grouped && !active && 'bg-tab-hoverBackground',
      )}
      onClick={() => activateSession(session.id)}
      onDoubleClick={() => startRename(session.id)}
      onMouseDown={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        void killSession(session.id);
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        openContextMenu(event.clientX, event.clientY, sessionMenu(session));
      }}
    >
      <SquareTerminal size={13} className="text-descriptionForeground shrink-0" />
      {renaming ? (
        <InlineRenameInput defaultValue={session.title} className="w-28 flex-none" onCommit={(title) => void commitRename(session.id, title)} onCancel={cancelRename} />
      ) : (
        <span className={cn('whitespace-nowrap', session.exited && 'text-descriptionForeground')}>{session.title}</span>
      )}
      <button
        type="button"
        title="Kill Terminal"
        className={cn('flex size-5 items-center justify-center rounded hover:bg-list-hoverBackground', !active && 'opacity-0 group-hover/tab:opacity-100')}
        onClick={(event) => {
          event.stopPropagation();
          void killSession(session.id);
        }}
      >
        <X size={13} />
      </button>
    </div>
  );
}

/** Tab strip of the Terminal view: one tab per session, plus new/split/kill actions. */
export function TerminalTabs() {
  const sessions = useTerminals((state) => state.sessions);
  const groups = useTerminals((state) => state.groups);
  const active = useTerminals((state) => state.active);
  const visible = groups.find((group) => active !== null && group.includes(active)) ?? [];

  return (
    <div className="bg-tab-inactiveBackground border-tab-border flex h-8 shrink-0 items-stretch border-b">
      <div role="tablist" className="flex min-w-0 flex-1 overflow-x-auto">
        {sessions.map((session) => (
          <Tab key={session.id} session={session} active={session.id === active} grouped={visible.length > 1 && visible.includes(session.id)} />
        ))}
      </div>
      <div className="text-descriptionForeground flex shrink-0 items-center gap-0.5 px-2">
        <IconButton label="New Terminal" size="sm" onClick={() => void newTerminal()}>
          <Plus size={14} />
        </IconButton>
        <IconButton label="Select Shell" size="sm" className="-ml-0.5 w-4" onClick={(event) => void openShellMenu(event)}>
          <ChevronDown size={12} />
        </IconButton>
        <IconButton label="Split Terminal" size="sm" disabled={!activeSession()} onClick={() => void splitTerminal()}>
          <Columns2 size={14} />
        </IconButton>
        <IconButton
          label="Kill Terminal"
          size="sm"
          disabled={!active}
          onClick={() => {
            const session = activeSession();
            if (session) void killSession(session.id);
          }}
        >
          <Trash2 size={14} />
        </IconButton>
      </div>
    </div>
  );
}
