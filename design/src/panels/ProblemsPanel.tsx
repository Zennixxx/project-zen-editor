import { ChevronRight, CircleAlert, Filter, Info, TriangleAlert } from 'lucide-react';
import { OUTPUT_LINES, PROBLEMS, type Problem } from '../mock/workspace';
import { fileIconUrl } from '../shell/icons/fileIcons';
import { Badge, Input, ListRow, Select } from '../ui';

const ICON: Record<Problem['severity'], React.ReactNode> = {
  error: <CircleAlert size={14} className="text-editorError-foreground shrink-0" />,
  warning: <TriangleAlert size={14} className="text-editorWarning-foreground shrink-0" />,
  info: <Info size={14} className="text-editorInfo-foreground shrink-0" />,
};

export function ProblemsPanel() {
  return (
    <div className="bg-panel-background flex h-full flex-col">
      <div className="flex shrink-0 justify-end px-3 pt-1.5">
        <Input placeholder="Filter (e.g. text, **/*.py, !**/tests/**)" leading={<Filter size={13} />} className="w-72" />
      </div>
      <div className="min-h-0 flex-1 overflow-auto py-1">
        {PROBLEMS.map((group) => (
          <div key={group.file}>
            <ListRow
              indent={8}
              leading={
                <>
                  <ChevronRight size={14} className="text-descriptionForeground rotate-90" />
                  <img src={fileIconUrl(group.file)} alt="" className="size-4" />
                </>
              }
              trailing={<Badge tone="neutral">{group.items.length}</Badge>}
            >
              {group.file} <span className="text-descriptionForeground ml-1 text-xs">{group.dir}</span>
            </ListRow>
            {group.items.map((item) => (
              <ListRow key={item.line} indent={36} leading={ICON[item.severity]} trailing={<span className="text-descriptionForeground shrink-0 text-xs">[Ln {item.line}, Col {item.column}]</span>}>
                {item.message} <span className="text-descriptionForeground ml-1 text-xs">{item.source}</span>
              </ListRow>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function OutputPanel({ channel = 'basedpyright', lines = OUTPUT_LINES }: { channel?: string; lines?: string[] }) {
  return (
    <div className="bg-panel-background flex h-full flex-col">
      <div className="flex shrink-0 justify-end px-3 pt-1.5">
        <Select className="w-44" value={channel} options={[channel, 'ruff', 'Tasks', 'Git', 'Agent'].map((v) => ({ value: v, label: v }))} />
      </div>
      <div className="text-foreground min-h-0 flex-1 overflow-auto px-3 py-1 font-mono text-xs leading-5 whitespace-pre">{lines.join('\n')}</div>
    </div>
  );
}
