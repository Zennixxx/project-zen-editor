import { Check, ChevronRight, CloudUpload, GitBranch, Minus, Plus, RefreshCw, TriangleAlert, Undo2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { fileIconUrl } from '../../icons/fileIcons';
import type { Change } from '../../services/git';
import { openLink } from '../../services/terminal';
import { useWorkspace } from '../../store/workspace';
import { SIZES } from '../../theme/sizes';
import { Badge, Button, Checkbox, EmptyState, IconButton, ListRow, Spinner, Textarea, cn } from '../../ui';
import { changeMenu, openChange } from './actions';
import { dirOf, GROUP_ORDER, GROUP_TITLES, leafOf, LETTER_CLASS, letterOf, type ChangeGroup } from './model';
import { commitChanges, discardChanges, initRepository, isGitRepo, refreshScm, setAmend, stageFiles, startScm, sync, toggleGroup, unstageFiles, useScm } from './store';

const GIT_DOWNLOAD_URL = 'https://git-scm.com/download/win';
const OVERSCAN = 10;
const rowHeight = SIZES.listRow;

type Item = { kind: 'group'; group: ChangeGroup; count: number; collapsed: boolean } | { kind: 'file'; group: ChangeGroup; change: Change };

const keyOf = (change: Change): string => `${change.group}:${change.path}`;

function RowAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <IconButton
      label={label}
      size="sm"
      className="size-5"
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
    >
      {children}
    </IconButton>
  );
}

function GroupHeader({ group, count, collapsed }: { group: ChangeGroup; count: number; collapsed: boolean }) {
  const groups = useScm((state) => state.groups);
  const changes = groups[group];
  return (
    <div
      className="text-sideBarSectionHeader-foreground group/row h-row hover:bg-list-hoverBackground flex cursor-default items-center gap-1 pr-2 pl-1 text-[11px] font-semibold tracking-wide uppercase"
      onClick={() => toggleGroup(group)}
    >
      <ChevronRight size={14} className={cn('shrink-0 transition-transform', !collapsed && 'rotate-90')} />
      <span className="min-w-0 flex-1 truncate">{GROUP_TITLES[group]}</span>
      <span className="text-descriptionForeground hidden items-center group-hover/row:flex">
        {group === 'staged' && (
          <RowAction label="Unstage All" onClick={() => void unstageFiles(changes.map((change) => change.path))}>
            <Minus size={13} />
          </RowAction>
        )}
        {(group === 'unstaged' || group === 'untracked') && (
          <>
            <RowAction label="Discard All" onClick={() => void discardChanges(changes)}>
              <Undo2 size={13} />
            </RowAction>
            <RowAction label="Stage All" onClick={() => void stageFiles(changes.map((change) => change.path))}>
              <Plus size={13} />
            </RowAction>
          </>
        )}
      </span>
      <Badge tone="neutral">{count}</Badge>
    </div>
  );
}

function FileRow({ change, selected, onSelect }: { change: Change; selected: boolean; onSelect: () => void }) {
  const staged = change.group === 'staged';
  const letter = letterOf(change);
  const dir = dirOf(change.rel);
  return (
    <ListRow
      indent={22}
      selected={selected}
      className="group/row"
      title={change.origRel ? `${change.origRel} → ${change.rel}` : change.rel}
      leading={<img src={fileIconUrl(leafOf(change.rel))} alt="" className="size-4 shrink-0" />}
      onClick={() => {
        onSelect();
        openChange(change, true);
      }}
      onDoubleClick={() => openChange(change, false)}
      onContextMenu={(event: MouseEvent) => {
        event.preventDefault();
        onSelect();
        changeMenu(change, event.clientX, event.clientY);
      }}
      trailing={
        <>
          <span className="hidden items-center group-hover/row:flex">
            {!staged && change.group !== 'conflict' && (
              <RowAction label="Discard Changes" onClick={() => void discardChanges([change])}>
                <Undo2 size={13} />
              </RowAction>
            )}
            <RowAction label={staged ? 'Unstage Changes' : 'Stage Changes'} onClick={() => void (staged ? unstageFiles([change.path]) : stageFiles([change.path]))}>
              {staged ? <Minus size={13} /> : <Plus size={13} />}
            </RowAction>
          </span>
          <span className={cn('w-3 shrink-0 text-center text-[11px] font-semibold', LETTER_CLASS[letter])}>{letter}</span>
        </>
      }
    >
      <span className={letter === 'D' ? 'line-through' : undefined}>{leafOf(change.rel)}</span>
      {dir && <span className="text-descriptionForeground ml-1.5 text-xs">{dir}</span>}
    </ListRow>
  );
}

function CommitBox() {
  const message = useScm((state) => state.message);
  const amend = useScm((state) => state.amend);
  const busy = useScm((state) => state.busy);
  const branch = useScm((state) => state.git.branch);
  const label = amend ? 'Amend Commit' : 'Commit';
  return (
    <div className="flex shrink-0 flex-col gap-1.5 px-3 pt-1 pb-2">
      <Textarea
        rows={amend ? 5 : 3}
        value={message}
        placeholder={`Message (Ctrl+Enter to commit${branch ? ` on ${branch}` : ''})`}
        onChange={(event) => useScm.setState({ message: event.target.value })}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void commitChanges();
          }
        }}
      />
      <Button variant="primary" disabled={busy !== null || !message.trim()} onClick={() => void commitChanges()}>
        {busy === label ? <Spinner size={14} className="text-button-foreground" /> : <Check size={14} />} {label}
      </Button>
      <Checkbox checked={amend} label="Amend previous commit" onChange={(event) => void setAmend(event.target.checked)} />
    </div>
  );
}

function Changes() {
  const groups = useScm((state) => state.groups);
  const collapsedGroups = useScm((state) => state.collapsed);
  const host = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewport(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const items = useMemo<Item[]>(() => {
    const list: Item[] = [];
    for (const group of GROUP_ORDER) {
      const changes = groups[group];
      if (changes.length === 0) continue;
      const collapsed = collapsedGroups.has(group);
      list.push({ kind: 'group', group, count: changes.length, collapsed });
      if (!collapsed) for (const change of changes) list.push({ kind: 'file', group, change });
    }
    return list;
  }, [groups, collapsedGroups]);

  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
  const last = Math.min(items.length, Math.ceil((scrollTop + viewport) / rowHeight) + OVERSCAN);
  return (
    <div ref={host} className="min-h-0 flex-1 overflow-auto pb-1" onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
      {items.length === 0 && <div className="text-descriptionForeground px-3 py-2 text-xs">No changes. The working tree is clean.</div>}
      <div className="relative" style={{ height: items.length * rowHeight }}>
        <div className="absolute inset-x-0" style={{ top: first * rowHeight }}>
          {items
            .slice(first, last)
            .map((item) =>
              item.kind === 'group' ? (
                <GroupHeader key={item.group} group={item.group} count={item.count} collapsed={item.collapsed} />
              ) : (
                <FileRow key={keyOf(item.change)} change={item.change} selected={selected === keyOf(item.change)} onSelect={() => setSelected(keyOf(item.change))} />
              ),
            )}
        </div>
      </div>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="wb-side text-sideBar-foreground flex h-full flex-col overflow-hidden">{children}</div>;
}

function Toolbar() {
  const git = useScm((state) => state.git);
  const busy = useScm((state) => state.busy);
  return (
    <div className="text-sideBarSectionHeader-foreground h-row flex shrink-0 items-center justify-between pr-1 pl-3 text-[11px] font-semibold tracking-wide uppercase">
      <span className="flex min-w-0 items-center gap-1.5">
        <GitBranch size={12} className="shrink-0" />
        <span className="truncate normal-case" title={git.upstream ? `${git.branch} → ${git.upstream}` : git.branch}>
          {git.branch || (git.head ? `HEAD ${git.head}` : 'No commits yet')}
        </span>
      </span>
      <span className="text-descriptionForeground flex items-center">
        <IconButton label="Sync Changes" size="sm" disabled={busy !== null} onClick={() => void sync()}>
          <CloudUpload size={14} />
        </IconButton>
        <IconButton label="Refresh" size="sm" onClick={() => void refreshScm()}>
          <RefreshCw size={13} />
        </IconButton>
      </span>
    </div>
  );
}

export function ScmView() {
  const folder = useWorkspace((state) => state.folder);
  const git = useScm((state) => state.git);
  const loaded = useScm((state) => state.loaded);
  const busy = useScm((state) => state.busy);

  useEffect(startScm, []);

  if (!folder)
    return (
      <Shell>
        <EmptyState icon={<GitBranch size={28} />} title="No folder opened" description="Open a folder to see its changes." />
      </Shell>
    );
  if (!loaded) {
    return (
      <Shell>
        <div className="flex justify-center py-6">
          <Spinner size={18} />
        </div>
      </Shell>
    );
  }
  if (!git.available) {
    return (
      <Shell>
        <EmptyState
          icon={<TriangleAlert size={28} />}
          title="Git is not installed"
          description="git was not found on PATH. Install Git for Windows and restart the editor."
          actions={
            <>
              <Button variant="primary" onClick={() => openLink(GIT_DOWNLOAD_URL)}>
                Download Git
              </Button>
              <Button onClick={() => void refreshScm()}>Check Again</Button>
            </>
          }
        />
      </Shell>
    );
  }
  if (!isGitRepo(git)) {
    return (
      <Shell>
        <EmptyState
          icon={<GitBranch size={28} />}
          title="Not a Git repository"
          description="This folder is not tracked. Initialize a repository to start tracking changes."
          actions={
            <Button variant="primary" disabled={busy !== null} onClick={() => void initRepository()}>
              Initialize Repository
            </Button>
          }
        />
      </Shell>
    );
  }
  return (
    <Shell>
      <Toolbar />
      <CommitBox />
      <Changes />
    </Shell>
  );
}
