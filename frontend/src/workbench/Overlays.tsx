import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { fuzzyScore } from '../commands/fuzzy';
import { dismissNotification, useNotifications } from '../store/notifications';
import { closeContextMenu, closePicker, resolveDialog, useOverlays, type PickerItem } from '../store/overlays';
import { Button, Dialog, MenuPanel, Toast, ToastStack, type MenuEntry } from '../ui';
import { Match, QuickPick } from './QuickPick';

const EDGE_MARGIN = 8;

function FloatingMenu({ x, y, entries }: { x: number; y: number; entries: MenuEntry[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPosition({
      left: Math.max(EDGE_MARGIN, Math.min(x, window.innerWidth - rect.width - EDGE_MARGIN)),
      top: Math.max(EDGE_MARGIN, Math.min(y, window.innerHeight - rect.height - EDGE_MARGIN)),
    });
  }, [x, y]);

  return (
    <div
      className="fixed inset-0 z-50"
      onMouseDown={closeContextMenu}
      onContextMenu={(event) => {
        event.preventDefault();
        closeContextMenu();
      }}
    >
      <div ref={ref} className="absolute" style={position} onMouseDown={(event) => event.stopPropagation()}>
        <MenuPanel entries={entries} onClose={closeContextMenu} />
      </div>
    </div>
  );
}

function Picker({ placeholder, items, initial, create, empty }: { placeholder: string; items: PickerItem[]; initial: number; create?: (query: string) => PickerItem | null; empty?: string }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(initial);
  const rows = useMemo(() => {
    const created = create?.(query.trim());
    const matching = query.trim()
      ? items
          .map((item) => ({ item, score: fuzzyScore(query, item.label) }))
          .filter((row): row is { item: PickerItem; score: number } => row.score !== null)
          .sort((a, b) => b.score - a.score)
          .map((row) => row.item)
      : items;
    return created ? [created, ...matching] : matching;
  }, [items, query, create]);

  const pick = (index: number) => {
    const row = rows[index];
    if (!row) return;
    closePicker();
    row.run();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') closePicker();
    else if (event.key === 'Enter') pick(active);
    else if (event.key === 'ArrowDown') setActive((i) => Math.min(i + 1, rows.length - 1));
    else if (event.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0));
    else return;
    event.preventDefault();
  };

  return (
    <div className="absolute inset-0 z-50" onMouseDown={closePicker}>
      <div onMouseDown={(event) => event.stopPropagation()}>
        <QuickPick
          value={query}
          placeholder={placeholder}
          items={rows.map((row, i) => ({
            label: <Match text={row.label} query={query.replaceAll(' ', '')} />,
            description: row.description,
            detail: row.detail,
            icon: row.icon,
            group: row.group && row.group !== rows[i - 1]?.group ? row.group : undefined,
          }))}
          active={active}
          empty={empty ?? 'No matching items'}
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

/** Dialogs, context menus, pickers and toasts for whichever window renders it. */
export function Overlays() {
  const dialog = useOverlays((state) => state.dialogs[0]);
  const menu = useOverlays((state) => state.menu);
  const picker = useOverlays((state) => state.picker);
  const notifications = useNotifications((state) => state.items);

  return (
    <>
      {picker && <Picker placeholder={picker.placeholder} items={picker.items} initial={picker.active} create={picker.create} empty={picker.empty} />}
      {menu && <FloatingMenu {...menu} />}
      {dialog && (
        <Dialog
          title={dialog.title}
          onClose={() => resolveDialog(undefined)}
          footer={dialog.buttons.map((button) => (
            <Button key={button.label} variant={button.variant} onClick={() => resolveDialog(button.value)}>
              {button.label}
            </Button>
          ))}
        >
          {dialog.body}
        </Dialog>
      )}
      {notifications.length > 0 && (
        <ToastStack className="fixed right-4 bottom-8 z-50">
          {notifications.map((item) => (
            <Toast
              key={item.id}
              kind={item.kind}
              title={item.title}
              message={item.message}
              actions={
                (item.code || item.actions) && (
                  <div className="flex w-full flex-col gap-2">
                    {item.code && <code className="bg-input-background rounded-sm px-2 py-1 font-mono text-xs break-all select-text">{item.code}</code>}
                    {item.actions && (
                      <div className="flex gap-2">
                        {item.actions.map((action) => (
                          <Button
                            key={action.label}
                            variant={action.primary ? 'primary' : undefined}
                            onClick={() => {
                              dismissNotification(item.id);
                              action.run();
                            }}
                          >
                            {action.label}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                )
              }
              onClose={() => dismissNotification(item.id)}
            />
          ))}
        </ToastStack>
      )}
    </>
  );
}
