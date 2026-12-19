import { Edit2, Keyboard, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { DEFAULT_KEYBINDINGS } from '../../commands/defaultKeybindings';
import { allCommands } from '../../commands/registry';
import {
  findConflicts,
  mergeKeybindings,
  useUserKeybindings,
  type MergedKeybinding,
} from '../../commands/userKeybindings';
import { IconButton, Input, Kbd } from '../../ui';
import { RecordShortcutDialog } from './RecordShortcutDialog';

const COLUMNS = 'grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_80px_72px] items-center gap-3 px-3';

interface KeybindingRow extends MergedKeybinding {
  title: string;
  hasConflict: boolean;
}

export function KeybindingsView() {
  const [search, setSearch] = useState('');
  const [selectedCommand, setSelectedCommand] = useState<KeybindingRow | null>(null);
  const [recordingRow, setRecordingRow] = useState<KeybindingRow | null>(null);

  const overrides = useUserKeybindings((s) => s.overrides);
  const setCommandKeybinding = useUserKeybindings((s) => s.setCommandKeybinding);
  const removeKeybinding = useUserKeybindings((s) => s.removeKeybinding);
  const resetCommandKeybinding = useUserKeybindings((s) => s.resetCommandKeybinding);

  const rows: KeybindingRow[] = useMemo(() => {
    const merged = mergeKeybindings(DEFAULT_KEYBINDINGS, overrides);
    const registered = allCommands();
    const commandMap = new Map<string, string>();
    for (const cmd of registered) {
      commandMap.set(cmd.id, cmd.title);
    }

    // Build map for conflict checking
    return merged.map((b) => {
      const conflicts = b.key ? findConflicts(merged, b.key, b.when, b.command) : [];
      return {
        ...b,
        title: commandMap.get(b.command) ?? b.command,
        hasConflict: conflicts.length > 0,
      };
    });
  }, [overrides]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;

    if (q === '@source:user') {
      return rows.filter((r) => r.source === 'user');
    }
    if (q === '@source:default') {
      return rows.filter((r) => r.source === 'default');
    }
    if (q === '@conflicts') {
      return rows.filter((r) => r.hasConflict);
    }

    return rows.filter(
      (r) =>
        r.command.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.key.toLowerCase().includes(q) ||
        (r.when ?? '').toLowerCase().includes(q),
    );
  }, [rows, search]);

  const handleSaveShortcut = (key: string) => {
    if (!recordingRow) return;
    void setCommandKeybinding(recordingRow.command, key, recordingRow.when);
    setRecordingRow(null);
  };

  return (
    <div className="bg-editor-background flex h-full flex-col">
      {/* Search Header */}
      <div className="flex shrink-0 items-center gap-3 px-5 pt-3 pb-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Type to search keybindings (try @source:user or @conflicts)"
          leading={<Search size={14} />}
          trailing={<Keyboard size={14} className="text-descriptionForeground" />}
          className="flex-1"
        />
      </div>

      {/* Table */}
      <div className="min-h-0 flex-1 overflow-auto px-2">
        <div className={`${COLUMNS} text-descriptionForeground border-b h-7 text-xs font-medium`}>
          <span>Command</span>
          <span>Keybinding</span>
          <span>When</span>
          <span>Source</span>
          <span className="text-right">Actions</span>
        </div>

        <div className="flex flex-col gap-0.5 pt-1">
          {filteredRows.map((row) => {
            const isSelected = selectedCommand?.command === row.command;
            return (
              <div
                key={`${row.command}-${row.key}-${row.when ?? ''}`}
                onClick={() => setSelectedCommand(row)}
                className={`${COLUMNS} hover:bg-list-hoverBackground group h-8 rounded-md text-xs ${
                  isSelected ? 'bg-list-activeSelectionBackground text-list-activeSelectionForeground' : ''
                }`}
              >
                <div className="flex min-w-0 flex-col">
                  <span className="truncate font-medium">{row.title}</span>
                  <span className="text-descriptionForeground truncate font-mono text-2xs">{row.command}</span>
                </div>

                <div className="flex items-center gap-1">
                  {row.key ? (
                    row.key.split(' ').map((stroke, i) => (
                      <span key={i} className="flex items-center gap-0.5">
                        {i > 0 && <span className="text-descriptionForeground mr-0.5"> </span>}
                        {stroke.split('+').map((part) => (
                          <Kbd key={part}>{part.toUpperCase()}</Kbd>
                        ))}
                      </span>
                    ))
                  ) : (
                    <span className="text-descriptionForeground">—</span>
                  )}
                  {row.hasConflict && (
                    <span
                      title="Keybinding conflict"
                      className="bg-editorWarning-foreground/20 text-editorWarning-foreground rounded px-1 text-2xs font-semibold"
                    >
                      !
                    </span>
                  )}
                </div>

                <span className="text-descriptionForeground truncate font-mono text-2xs">{row.when || '—'}</span>

                <span className="text-descriptionForeground text-2xs">{row.source}</span>

                <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100">
                  <IconButton label="Change keybinding" size="sm" onClick={() => setRecordingRow(row)}>
                    <Edit2 size={12} />
                  </IconButton>
                  {row.source === 'user' && (
                    <IconButton
                      label="Reset to default"
                      size="sm"
                      onClick={() => void resetCommandKeybinding(row.command)}
                    >
                      <RotateCcw size={12} />
                    </IconButton>
                  )}
                  <IconButton
                    label="Remove keybinding"
                    size="sm"
                    onClick={() => void removeKeybinding(row.command, row.key)}
                  >
                    <Trash2 size={12} />
                  </IconButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Record Dialog */}
      {recordingRow && (
        <RecordShortcutDialog
          command={recordingRow.command}
          commandTitle={recordingRow.title}
          initialKey={recordingRow.key}
          onSave={handleSaveShortcut}
          onClose={() => setRecordingRow(null)}
        />
      )}
    </div>
  );
}
