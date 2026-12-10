import { SquareTerminal } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { copyText, readClipboardText } from '../../services/files';
import { useThemeSettings } from '../../store/settings';
import { openContextMenu } from '../../store/overlays';
import { Button, cn, EmptyState } from '../../ui';
import { useResolvedTheme } from '../../workbench/useThemeStyle';
import { FindWidget } from './FindWidget';
import { attachInstance, detachInstance, setAppearance, setViewport } from './instances';
import { TerminalTabs } from './TerminalTabs';
import { killSession, newTerminal, openFind, splitTerminal, startTerminals, terminalInstance, useTerminals } from './store';

function TerminalPane({ id, separated }: { id: string; separated: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const isActive = useTerminals((state) => state.active === id);
  const findOpen = useTerminals((state) => state.find?.id === id);
  const focusPending = useTerminals((state) => state.focusPending);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    terminalInstance(id);
    attachInstance(id, element);
    return () => detachInstance(id, element);
  }, [id]);

  useEffect(() => {
    if (!isActive || !focusPending) return;
    terminalInstance(id).term.focus();
    useTerminals.setState({ focusPending: false });
  }, [id, isActive, focusPending]);

  const showMenu = (x: number, y: number) => {
    const { term } = terminalInstance(id);
    openContextMenu(x, y, [
      { label: 'Copy', shortcut: 'Ctrl+Shift+C', disabled: !term.hasSelection(), onSelect: () => void copyText(term.getSelection()).catch(() => undefined) },
      {
        label: 'Paste',
        shortcut: 'Ctrl+V',
        onSelect: () =>
          void readClipboardText()
            .then((text) => text && term.paste(text))
            .catch(() => undefined),
      },
      { label: 'Select All', onSelect: () => term.selectAll() },
      { label: 'Clear', onSelect: () => term.clear() },
      { type: 'separator' },
      { label: 'Find', shortcut: 'Ctrl+F', onSelect: () => openFind(id) },
      { label: 'Split Terminal', onSelect: () => void splitTerminal() },
      { label: 'Kill Terminal', danger: true, onSelect: () => void killSession(id) },
    ]);
  };

  return (
    <div
      className={cn('relative min-w-0 flex-1', separated && 'border-tab-border border-l')}
      onFocusCapture={() => useTerminals.setState((state) => (state.active === id ? state : { active: id }))}
      onContextMenu={(event) => {
        event.preventDefault();
        showMenu(event.clientX, event.clientY);
      }}
    >
      <div ref={host} className="h-full w-full" />
      {findOpen && <FindWidget id={id} />}
    </div>
  );
}

export function TerminalView() {
  const theme = useResolvedTheme();
  const { codeSize } = useThemeSettings();
  const loaded = useTerminals((state) => state.loaded);
  const groups = useTerminals((state) => state.groups);
  const active = useTerminals((state) => state.active);
  const sessions = useTerminals((state) => state.sessions);
  const alive = new Set(sessions.map((session) => session.id));
  const shown = (groups.find((group) => active !== null && group.includes(active)) ?? groups[0] ?? []).filter((id) => alive.has(id));

  useLayoutEffect(() => setAppearance(theme.tokens, codeSize), [theme, codeSize]);
  useEffect(startTerminals, []);

  return (
    <div className="bg-terminal-background flex h-full min-h-0 flex-col">
      <TerminalTabs />
      <div ref={setViewport} className={cn('relative flex min-h-0 flex-1', shown.length === 0 && 'overflow-auto')}>
        {shown.map((id, index) => (
          <TerminalPane key={id} id={id} separated={index > 0} />
        ))}
        {loaded && shown.length === 0 && (
          <EmptyState
            className="m-auto gap-1 py-3"
            icon={<SquareTerminal size={20} />}
            title="No terminals"
            description="Start a shell in the workspace folder."
            actions={
              <Button variant="primary" onClick={() => void newTerminal()}>
                New Terminal
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}
