import { Check, ChevronDown, Minus, Plus, RefreshCw, Undo2 } from 'lucide-react';
import { STAGED, UNSTAGED, type ScmFile } from '../mock/workspace';
import { fileIconUrl } from '../shell/icons/fileIcons';
import { Button, Checkbox, IconButton, ListRow, Textarea } from '../ui';
import { GIT_COLOR } from './Explorer';
import { Section, SideView } from './Section';

function FileRow({ file, staged }: { file: ScmFile; staged?: boolean }) {
  return (
    <ListRow
      indent={22}
      leading={<img src={fileIconUrl(file.name)} alt="" className="size-4 shrink-0" />}
      className="group/row"
      trailing={
        <>
          <span className="hidden items-center group-hover/row:flex">
            {!staged && (
              <IconButton label="Discard" size="sm" className="size-5">
                <Undo2 size={13} />
              </IconButton>
            )}
            <IconButton label={staged ? 'Unstage' : 'Stage'} size="sm" className="size-5">
              {staged ? <Minus size={13} /> : <Plus size={13} />}
            </IconButton>
          </span>
          <span className={`w-3 text-center text-[11px] font-semibold ${GIT_COLOR[file.status]}`}>{file.status}</span>
        </>
      }
    >
      <span className={file.status === 'D' ? 'line-through' : ''}>{file.name}</span>
      <span className="text-descriptionForeground ml-1.5 text-xs">{file.dir}</span>
    </ListRow>
  );
}

export function ScmView({ amend }: { amend?: boolean }) {
  return (
    <SideView
      actions={
        <>
          <Check size={14} />
          <RefreshCw size={13} />
        </>
      }
    >
      <div className="flex shrink-0 flex-col gap-1.5 px-3 pt-1 pb-2">
        <Textarea rows={amend ? 5 : 3} defaultValue={amend ? 'Retry storage errors with backoff\n\nHandle OSError as a transient failure.' : ''} placeholder="Message (Ctrl+Enter to commit on main)" />
        <div className="flex">
          <Button variant="primary" className="flex-1 rounded-r-none">
            <Check size={14} /> {amend ? 'Amend Commit' : 'Commit'}
          </Button>
          <Button variant="primary" className="border-button-foreground/20 rounded-l-none border-l px-1.5" title="Commit options">
            <ChevronDown size={14} />
          </Button>
        </div>
        <Checkbox defaultChecked={amend} label="Amend previous commit" />
      </div>
      <div className="min-h-0 flex-1 overflow-auto pb-1">
        <Section title="Staged Changes" count={STAGED.length}>
          {STAGED.map((f) => (
            <FileRow key={f.name} file={f} staged />
          ))}
        </Section>
        <Section title="Changes" count={UNSTAGED.length}>
          {UNSTAGED.map((f) => (
            <FileRow key={f.name} file={f} />
          ))}
        </Section>
      </div>
    </SideView>
  );
}
