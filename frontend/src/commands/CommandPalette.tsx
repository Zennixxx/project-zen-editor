import { useMemo, useState, type KeyboardEvent } from 'react';
import { useLayout } from '../store/layout';
import { Match, QuickPick, type QuickPickItem } from '../workbench/QuickPick';
import { useContextKeys } from './context';
import { fuzzyScore } from './fuzzy';
import { allCommands, commandLabel, executeCommand, type Command } from './registry';
import { shortcutFor } from './useKeybindings';
import { evaluateWhen } from './when';

const RECENT_KEY = 'zen-recent-commands';
const MAX_RECENT = 5;

function readRecent(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function remember(id: string): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter((other) => other !== id)].slice(0, MAX_RECENT)));
  } catch {
    // The recent list is a convenience; the palette works without it.
  }
}

interface Row {
  command: Command;
  group?: string;
}

function buildRows(query: string, commands: Command[], recent: string[]): Row[] {
  if (query.trim()) {
    return commands
      .map((command) => ({ command, score: fuzzyScore(query, commandLabel(command)) }))
      .filter((row): row is { command: Command; score: number } => row.score !== null)
      .sort((a, b) => b.score - a.score)
      .map(({ command }) => ({ command }));
  }
  const byLabel = (a: Command, b: Command) => commandLabel(a).localeCompare(commandLabel(b));
  const recents = recent.flatMap((id) => commands.filter((command) => command.id === id));
  const others = commands.filter((command) => !recent.includes(command.id)).sort(byLabel);
  return [
    ...recents.map((command, i) => ({ command, group: i === 0 ? 'Recently used' : undefined })),
    ...others.map((command, i) => ({ command, group: i === 0 && recents.length > 0 ? 'All commands' : undefined })),
  ];
}

export function CommandPalette() {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const context = useContextKeys();
  const [recent] = useState(readRecent);
  const rows = useMemo(
    () =>
      buildRows(
        query,
        allCommands().filter((command) => evaluateWhen(command.when, context)),
        recent,
      ),
    [query, context, recent],
  );

  const close = () => useLayout.setState({ paletteOpen: false });
  const pick = (index: number) => {
    const row = rows[index];
    if (!row) return;
    close();
    remember(row.command.id);
    executeCommand(row.command.id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') close();
    else if (event.key === 'Enter') pick(active);
    else if (event.key === 'ArrowDown') setActive((i) => Math.min(i + 1, rows.length - 1));
    else if (event.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0));
    else return;
    event.preventDefault();
  };

  const items: QuickPickItem[] = rows.map(({ command, group }) => ({
    label: <Match text={commandLabel(command)} query={query.replaceAll(' ', '')} />,
    shortcut: shortcutFor(command.id),
    group,
  }));

  return (
    <div className="absolute inset-0 z-50" onMouseDown={close}>
      <div onMouseDown={(event) => event.stopPropagation()}>
        <QuickPick
          value={query}
          placeholder="Type a command"
          items={items}
          active={active}
          empty="No matching commands"
          onChange={(value) => {
            setQuery(value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          onPick={pick}
          onHover={setActive}
        />
      </div>
    </div>
  );
}
