import { ArrowUp, AtSign, FileText, Folder, Square, TextSelect, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, type ChangeEvent, type KeyboardEvent } from 'react';
import type { ContextItem } from '../../services/agent';
import { notify } from '../../store/notifications';
import { useWorkspace } from '../../store/workspace';
import { Chip, type MenuEntry } from '../../ui';
import { activeCodeEditor, useActiveEditor } from '../editor/activeEditor';
import { getProblems } from '../lsp/problems';
import { buildContext, chipLabel, problemsItem, selectionItem } from './context';
import { modelOf, thinkingLabel, thinkingLevels } from './model';
import { addChip, removeChip, sendChat, setDraft, setMode, setModel, setThinking, stopChat, useAgent } from './store';
import { UpMenu } from './UpMenu';

const MAX_ROWS_PX = 160;

interface Props {
  running: boolean;
  blocked: string;
  onPick: (kind: 'file' | 'folder') => void;
}

function attachSelection(): void {
  const editor = activeCodeEditor();
  const path = useActiveEditor.getState().path;
  const selection = editor?.getSelection();
  const model = editor?.getModel();
  const item = editor && path && selection && model ? selectionItem(path, model.getValueInRange(selection), selection.startLineNumber, selection.endLineNumber) : null;
  if (item) addChip(item);
  else notify('info', 'No selection', 'Select some code in an editor first.');
}

function attachProblems(folder: string): void {
  const item = problemsItem(getProblems(), folder);
  if (item) addChip(item);
  else notify('info', 'No problems', 'The Problems view is empty.');
}

function chipIcon(item: ContextItem) {
  if (item.kind === 'folder') return <Folder size={12} className="shrink-0" />;
  return <FileText size={12} className="shrink-0" />;
}

export function Composer({ running, blocked, onPick }: Props) {
  const hasKey = useAgent((state) => state.hasKey);
  const models = useAgent((state) => state.models);
  const prefs = useAgent((state) => state.prefs);
  const chips = useAgent((state) => state.chips);
  const includeActive = useAgent((state) => state.includeActive);
  const draft = useAgent((state) => state.draft);
  const focusTick = useAgent((state) => state.focusTick);
  const folder = useWorkspace((state) => state.folder);
  const activePath = useActiveEditor((state) => state.path);
  const field = useRef<HTMLTextAreaElement>(null);

  const model = modelOf(models, prefs.model);
  const levels = model ? thinkingLevels(model.thinking) : [];
  const items = useMemo(() => buildContext(activePath, includeActive, chips), [activePath, includeActive, chips]);
  const disabled = hasKey !== true || blocked !== '';
  const canSend = !disabled && !running && draft.trim() !== '' && prefs.model !== '';

  useEffect(() => {
    if (focusTick > 0) field.current?.focus();
  }, [focusTick]);

  useEffect(() => {
    const element = field.current;
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${Math.min(element.scrollHeight, MAX_ROWS_PX)}px`;
  }, [draft]);

  const send = () => {
    if (!canSend) return;
    const text = draft.trim();
    setDraft('');
    void sendChat(text).then((accepted) => {
      if (!accepted) setDraft(text);
    });
  };

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const { value, selectionStart } = event.target;
    const typed = value.charAt(selectionStart - 1);
    // An "@" that starts a word opens the file picker instead of staying in the text.
    if (typed === '@' && /^\s?$/.test(value.charAt(selectionStart - 2)) && folder) {
      setDraft(value.slice(0, selectionStart - 1) + value.slice(selectionStart));
      onPick('file');
      return;
    }
    setDraft(value);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      send();
    } else if (event.key === 'Escape' && running) {
      event.preventDefault();
      void stopChat();
    }
  };

  const contextMenu: MenuEntry[] = [
    { label: 'File…', icon: <FileText size={13} />, disabled: !folder, onSelect: () => onPick('file') },
    { label: 'Folder…', icon: <Folder size={13} />, disabled: !folder, onSelect: () => onPick('folder') },
    { label: 'Selection', icon: <TextSelect size={13} />, onSelect: attachSelection },
    { label: 'Problems', icon: <TriangleAlert size={13} />, onSelect: () => attachProblems(folder) },
  ];

  const modelMenu: MenuEntry[] = models.map((entry) => ({ label: entry.displayName || entry.id, checked: entry.id === prefs.model, onSelect: () => setModel(entry.id) }));
  const thinkingMenu: MenuEntry[] = model
    ? [
        { label: model.thinking.default ? `Default (${model.thinking.default})` : 'Default', checked: prefs.thinking === '', onSelect: () => setThinking('') },
        ...levels.map((level) => ({ label: level, checked: prefs.thinking === level, onSelect: () => setThinking(level) })),
      ]
    : [];

  const placeholder = hasKey === false ? 'Add an API key to start' : blocked || (prefs.mode === 'agent' ? 'Ask or tell the agent what to change…' : 'Ask about your code…');
  const chipButton = 'hover:bg-list-hoverBackground rounded-sm px-1 py-0.5 whitespace-nowrap';

  return (
    <div className="border-editorWidget-border relative m-2 shrink-0 rounded-lg border">
      {items.length > 0 && (
        <div className="flex flex-wrap gap-1 px-2 pt-2">
          {items.map((item, i) => (
            <Chip key={`${item.kind}:${item.path ?? ''}:${item.startLine ?? i}`} icon={chipIcon(item)} onRemove={() => removeChip(item)}>
              {chipLabel(item, folder)}
            </Chip>
          ))}
        </div>
      )}
      <textarea
        ref={field}
        rows={1}
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        aria-label="Message"
        className="placeholder:text-input-placeholderForeground block w-full resize-none bg-transparent px-3 py-2 text-[13px] outline-none disabled:opacity-60"
        onChange={onChange}
        onKeyDown={onKeyDown}
      />
      <div className="text-descriptionForeground flex items-center justify-between gap-1 px-2 pb-2 text-[11px]">
        <span className="flex min-w-0 items-center gap-1">
          <span className="border-input-border bg-input-background flex shrink-0 rounded-sm border">
            {(['ask', 'agent'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={running}
                aria-pressed={prefs.mode === mode}
                title={mode === 'ask' ? 'Ask: read-only answers' : 'Agent: can propose edits and run commands'}
                className={`rounded-sm px-1.5 py-0.5 capitalize ${prefs.mode === mode ? 'bg-inputOption-activeBackground text-inputOption-activeForeground' : 'hover:text-foreground'}`}
                onClick={() => setMode(mode)}
              >
                {mode}
              </button>
            ))}
          </span>
          <UpMenu
            entries={modelMenu}
            trigger={({ open, toggle }) => (
              <button
                type="button"
                title="Model"
                disabled={models.length === 0}
                className={`${chipButton} max-w-full truncate ${open ? 'bg-list-hoverBackground text-foreground' : ''}`}
                onClick={toggle}
              >
                {model?.displayName || model?.id || 'No model'}
              </button>
            )}
          />
          {model && model.thinking.kind !== 'none' && (
            <UpMenu
              entries={thinkingMenu}
              trigger={({ open, toggle }) => (
                <button type="button" title="Thinking level" className={`${chipButton} ${open ? 'bg-list-hoverBackground text-foreground' : ''}`} onClick={toggle}>
                  {thinkingLabel(model, prefs.thinking)}
                </button>
              )}
            />
          )}
          <UpMenu
            entries={contextMenu}
            trigger={({ open, toggle }) => (
              <button type="button" title="Add context" aria-label="Add context" className={`${chipButton} ${open ? 'bg-list-hoverBackground text-foreground' : ''}`} onClick={toggle}>
                <AtSign size={13} />
              </button>
            )}
          />
        </span>
        {running ? (
          <button
            type="button"
            title="Stop"
            aria-label="Stop"
            className="bg-button-secondaryBackground text-button-secondaryForeground flex size-6 shrink-0 items-center justify-center rounded-full"
            onClick={() => void stopChat()}
          >
            <Square size={10} className="fill-current" />
          </button>
        ) : (
          <button
            type="button"
            title="Send"
            aria-label="Send"
            disabled={!canSend}
            className="bg-button-background text-button-foreground flex size-6 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
            onClick={send}
          >
            <ArrowUp size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
