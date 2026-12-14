import { Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { EmptyState, IconButton, Select } from '../../ui';
import { clearOutput, selectOutput, useOutput } from './store';

const FOLLOW_SLACK_PX = 24;

export function OutputView() {
  const channels = useOutput((s) => s.channels);
  const selected = useOutput((s) => s.selected);
  const lines = useOutput((s) => s.lines[s.selected]);
  const scroller = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  useEffect(() => {
    const el = scroller.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [lines, selected]);

  if (channels.length === 0) {
    return (
      <div className="bg-panel-background flex h-full items-center justify-center">
        <EmptyState title="No output yet" description="Language servers and tasks write their logs here." />
      </div>
    );
  }

  return (
    <div className="bg-panel-background flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-end gap-1 px-3 pt-1.5">
        <Select key={`${selected}:${channels.length}`} className="w-44" value={selected} options={channels.map((name) => ({ value: name, label: name }))} onChange={selectOutput} />
        <IconButton label="Clear Output" size="sm" onClick={() => clearOutput(selected)}>
          <Trash2 size={14} />
        </IconButton>
      </div>
      <div
        ref={scroller}
        className="text-foreground min-h-0 flex-1 overflow-auto px-3 py-1 font-mono text-xs leading-5 whitespace-pre select-text"
        onScroll={(event) => {
          const el = event.currentTarget;
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_SLACK_PX;
        }}
      >
        {lines?.join('\n')}
      </div>
    </div>
  );
}
