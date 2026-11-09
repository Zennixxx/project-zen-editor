import { Keyboard, Search, TriangleAlert } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { KEYBINDINGS } from '../../mock/workspace';
import { Backdrop } from '../../shell/QuickPick';
import { Workbench } from '../../shell/Workbench';
import { Dialog, Input, Kbd } from '../../ui';

const COLUMNS = 'grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_72px] items-center gap-3 px-3';

function Table({ selected }: { selected?: string }) {
  return (
    <div className="bg-editor-background flex h-full flex-col">
      <div className="shrink-0 px-5 pt-3 pb-2">
        <Input placeholder="Type to search keybindings" leading={<Search size={14} />} trailing={<Keyboard size={14} className="text-descriptionForeground" />} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2">
        <div className={`${COLUMNS} text-descriptionForeground h-7 text-xs font-medium`}>
          <span>Command</span>
          <span>Keybinding</span>
          <span>When</span>
          <span>Source</span>
        </div>
        {KEYBINDINGS.map((row) => (
          <div key={row.command} className={`${COLUMNS} hover:bg-list-hoverBackground h-7 rounded-md ${row.command === selected ? 'bg-list-activeSelectionBackground text-list-activeSelectionForeground' : ''}`}>
            <span className="truncate">{row.command}</span>
            <span className="flex gap-1">
              {row.keys.split(' ').map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
            </span>
            <span className="text-descriptionForeground truncate font-mono text-xs">{row.when}</span>
            <span className="text-descriptionForeground text-xs">{row.source}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function RecordDialog({ conflict }: { conflict: boolean }) {
  return (
    <Backdrop>
      <Dialog inline title="Press desired key combination, then Enter">
        <div className="border-focusBorder bg-input-background flex h-9 items-center justify-center gap-1 rounded-md border">
          {conflict ? (
            <>
              <Kbd>Ctrl</Kbd>+<Kbd>P</Kbd>
            </>
          ) : (
            <>
              <Kbd>Ctrl</Kbd>+<Kbd>Alt</Kbd>+<span className="text-descriptionForeground">…</span>
            </>
          )}
        </div>
        {conflict && (
          <div className="mt-2 flex items-start gap-1.5 text-xs">
            <TriangleAlert size={13} className="text-editorWarning-foreground mt-0.5 shrink-0" />
            <span>
              Already assigned to <a className="text-textLink-foreground">Go to File</a>. Both commands will share this shortcut.
            </span>
          </div>
        )}
      </Dialog>
    </Backdrop>
  );
}

export function KeybindingsEditor({ state }: ScreenProps) {
  return (
    <Workbench
      panel={null}
      editors={[[{ id: 'keybindings', title: 'Keyboard Shortcuts', node: <Table selected={state === 'table' ? undefined : 'Toggle Terminal'} />, actions: 'editor' }]]}
      overlay={state === 'table' ? undefined : <RecordDialog conflict={state === 'conflict'} />}
    />
  );
}
