import { TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEFAULT_KEYBINDINGS } from '../../commands/defaultKeybindings';
import { strokeOf } from '../../commands/keybindings';
import { findConflicts, mergeKeybindings, useUserKeybindings } from '../../commands/userKeybindings';
import { Dialog, Kbd } from '../../ui';

interface RecordShortcutDialogProps {
  command: string;
  commandTitle?: string;
  initialKey?: string;
  onSave: (key: string) => void;
  onClose: () => void;
}

export function RecordShortcutDialog({
  command,
  commandTitle,
  initialKey,
  onSave,
  onClose,
}: RecordShortcutDialogProps) {
  const [recordedKey, setRecordedKey] = useState<string>(initialKey ?? '');
  const setRecording = useUserKeybindings((s) => s.setRecording);
  const overrides = useUserKeybindings((s) => s.overrides);

  useEffect(() => {
    setRecording(true);
    return () => setRecording(false);
  }, [setRecording]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === 'Escape') {
        onClose();
        return;
      }

      if (event.key === 'Enter') {
        if (recordedKey) {
          onSave(recordedKey);
        }
        return;
      }

      if (event.key === 'Backspace' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        setRecordedKey('');
        return;
      }

      const stroke = strokeOf(event);
      if (!stroke) return;

      setRecordedKey((prev) => {
        if (!prev) return stroke;
        const parts = prev.split(' ');
        if (parts.length === 1 && (prev.startsWith('ctrl+k') || prev.startsWith('cmd+k'))) {
          return `${prev} ${stroke}`;
        }
        return stroke;
      });
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordedKey, onSave, onClose]);

  const merged = mergeKeybindings(DEFAULT_KEYBINDINGS, overrides);
  const conflicts = recordedKey ? findConflicts(merged, recordedKey, undefined, command) : [];

  return (
    <Dialog title={commandTitle ? `Shortcut for ${commandTitle}` : 'Press desired key combination, then Enter'} onClose={onClose}>
      <div className="border-focusBorder bg-input-background flex min-h-10 items-center justify-center gap-1.5 rounded-md border px-3 py-2 text-sm">
        {recordedKey ? (
          recordedKey.split(' ').map((stroke, i) => (
            <span key={i} className="flex items-center gap-1">
              {i > 0 && <span className="text-descriptionForeground">then</span>}
              {stroke.split('+').map((part) => (
                <Kbd key={part}>{part.toUpperCase()}</Kbd>
              ))}
            </span>
          ))
        ) : (
          <span className="text-descriptionForeground text-xs">Waiting for key press…</span>
        )}
      </div>

      {conflicts.length > 0 && (
        <div className="bg-editorWarning-foreground/10 border-editorWarning-foreground/30 mt-3 flex items-start gap-2 rounded-md border p-2 text-xs">
          <TriangleAlert size={14} className="text-editorWarning-foreground mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">Shortcut Conflict</p>
            <p className="text-descriptionForeground">
              Already assigned to <span className="font-mono">{conflicts.map((c) => c.command).join(', ')}</span>.
            </p>
          </div>
        </div>
      )}

      <div className="text-descriptionForeground mt-3 flex justify-between text-2xs">
        <span>Enter to save</span>
        <span>Backspace to clear</span>
        <span>Escape to cancel</span>
      </div>
    </Dialog>
  );
}
