import { ChevronsDownUp, FilePlus, FolderOpen, FolderPlus, RefreshCw, SquareTerminal } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { fileIconUrl, folderIconUrl } from '../../icons/fileIcons';
import { readConfig } from '../../store/config';
import { SIZES } from '../../theme/sizes';
import { openContextMenu } from '../../store/overlays';
import { useSettings } from '../../store/settings';
import { folderName, pickAndOpenFolder, useWorkspace } from '../../store/workspace';
import { LETTER_CLASS } from '../scm/model';
import { startScm, useScm } from '../scm/store';
import { Button, EmptyState, IconButton, InlineRenameInput, TreeRow, type MenuEntry } from '../../ui';
import { OutlineSection } from '../outline/OutlineSection';
import { openTerminalAt } from '../terminal/commands';
import { clipboardPaste, clipboardPut, commitCreate, commitRename, copyPaths, deleteSelection, dropEntries, openInEditor, reveal, selectedPaths, startCreate } from './actions';
import { compileGlobs } from './glob';
import { collapseAll, flattenTree, parentOf, refreshExplorer, setExpanded, startExplorer, useExplorer, type Row } from './store';

const DRAG_TYPE = 'application/x-zen-paths';
const OVERSCAN = 8;
const AUTO_EXPAND_MS = 600;
const rowHeight = SIZES.listRow;

type ListItem = { kind: 'row'; row: Row } | { kind: 'create'; depth: number };

function select(row: Row, rows: Row[], event: Pick<MouseEvent, 'ctrlKey' | 'shiftKey' | 'metaKey'>): void {
  const { selection, anchor } = useExplorer.getState();
  const path = row.entry.path;
  if (event.shiftKey && anchor) {
    const from = rows.findIndex((candidate) => candidate.entry.path === anchor);
    const to = rows.findIndex((candidate) => candidate.entry.path === path);
    if (from >= 0 && to >= 0) {
      const range = rows.slice(Math.min(from, to), Math.max(from, to) + 1).map((candidate) => candidate.entry.path);
      useExplorer.setState({ selection: new Set(range), focused: path });
      return;
    }
  }
  if (event.ctrlKey || event.metaKey) {
    const next = new Set(selection);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    useExplorer.setState({ selection: next, focused: path, anchor: path });
    return;
  }
  useExplorer.setState({ selection: new Set([path]), focused: path, anchor: path });
}

function targetDirOf(row: Row | null, folder: string): string {
  if (!row) return folder;
  return row.entry.isDir ? row.entry.path : parentOf(row.entry.path);
}

function rowMenu(row: Row | null, folder: string, rows: Row[]): MenuEntry[] {
  const separator: MenuEntry = { type: 'separator' };
  const dir = targetDirOf(row, folder);
  const canPaste = useExplorer.getState().clipboard !== null;
  const common: MenuEntry[] = [
    { label: 'New File…', onSelect: () => startCreate(false, dir) },
    { label: 'New Folder…', onSelect: () => startCreate(true, dir) },
  ];
  const target = row?.entry.path ?? folder;
  const terminal: MenuEntry = { label: 'Open in Terminal', icon: <SquareTerminal size={13} />, onSelect: () => void openTerminalAt(dir) };
  const revealItem: MenuEntry = { label: 'Reveal in File Explorer', shortcut: 'Shift+Alt+R', onSelect: () => reveal(target) };
  if (!row) {
    return [
      ...common,
      separator,
      revealItem,
      terminal,
      separator,
      { label: 'Paste', shortcut: 'Ctrl+V', disabled: !canPaste, onSelect: () => void clipboardPaste(folder) },
      { label: 'Copy Path', onSelect: () => copyPaths(false, [folder]) },
    ];
  }
  if (!useExplorer.getState().selection.has(target)) select(row, rows, { ctrlKey: false, shiftKey: false, metaKey: false });
  return [
    ...common,
    separator,
    revealItem,
    terminal,
    separator,
    { label: 'Cut', shortcut: 'Ctrl+X', onSelect: () => clipboardPut(true) },
    { label: 'Copy', shortcut: 'Ctrl+C', onSelect: () => clipboardPut(false) },
    { label: 'Paste', shortcut: 'Ctrl+V', disabled: !canPaste, onSelect: () => void clipboardPaste(dir) },
    separator,
    { label: 'Copy Path', shortcut: 'Shift+Alt+C', onSelect: () => copyPaths(false) },
    { label: 'Copy Relative Path', onSelect: () => copyPaths(true) },
    separator,
    { label: 'Rename…', shortcut: 'F2', onSelect: () => useExplorer.setState({ renaming: target }) },
    { label: 'Delete', shortcut: 'Del', danger: true, onSelect: () => void deleteSelection() },
  ];
}

function ToolbarButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <IconButton label={label} size="sm" onClick={onClick}>
      {children}
    </IconButton>
  );
}

function NoFolder() {
  return (
    <div className="wb-side flex h-full flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-auto">
        <EmptyState
          icon={<FolderOpen size={28} />}
          title="No folder opened"
          description="Open a folder to browse its files."
          actions={
            <Button variant="primary" onClick={() => void pickAndOpenFolder()}>
              Open Folder
            </Button>
          }
        />
      </div>
      <OutlineSection />
    </div>
  );
}

export function Explorer() {
  const folder = useWorkspace((state) => state.folder);
  return folder ? <Tree folder={folder} /> : <NoFolder />;
}

function Tree({ folder }: { folder: string }) {
  const children = useExplorer((state) => state.children);
  const expanded = useExplorer((state) => state.expanded);
  const loading = useExplorer((state) => state.loading);
  const selection = useExplorer((state) => state.selection);
  const focused = useExplorer((state) => state.focused);
  const renaming = useExplorer((state) => state.renaming);
  const creating = useExplorer((state) => state.creating);
  const clipboard = useExplorer((state) => state.clipboard);
  const dropTarget = useExplorer((state) => state.dropTarget);
  const sources = useSettings((state) => state.sources);
  const decorations = useScm((state) => state.decorations);

  const host = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(0);
  const [hasFocus, setHasFocus] = useState(false);
  const expandTimer = useRef<number | undefined>(undefined);

  useEffect(startExplorer, []);
  useEffect(startScm, []);

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewport(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const rows = useMemo(() => flattenTree(folder, children, expanded, compileGlobs(readConfig(sources).filesExclude)), [folder, children, expanded, sources]);

  const items = useMemo<ListItem[]>(() => {
    const list: ListItem[] = rows.map((row) => ({ kind: 'row', row }));
    if (!creating) return list;
    if (creating.dir === folder) return [{ kind: 'create', depth: 0 }, ...list];
    const at = rows.findIndex((row) => row.entry.path === creating.dir);
    if (at < 0) return [{ kind: 'create', depth: 0 }, ...list];
    list.splice(at + 1, 0, { kind: 'create', depth: (rows[at]?.depth ?? 0) + 1 });
    return list;
  }, [rows, creating, folder]);

  const scrollToIndex = (index: number) => {
    const element = host.current;
    if (!element) return;
    const top = index * rowHeight;
    if (top < element.scrollTop) element.scrollTop = top;
    else if (top + rowHeight > element.scrollTop + element.clientHeight) element.scrollTop = top + rowHeight - element.clientHeight;
  };

  const focusRow = (index: number, extend: boolean) => {
    const row = rows[Math.max(0, Math.min(index, rows.length - 1))];
    if (!row) return;
    if (extend) select(row, rows, { ctrlKey: false, shiftKey: true, metaKey: false });
    else select(row, rows, { ctrlKey: false, shiftKey: false, metaKey: false });
    const listIndex = items.findIndex((item) => item.kind === 'row' && item.row === row);
    scrollToIndex(listIndex);
  };

  const activate = (row: Row, preview: boolean) => {
    if (row.entry.isDir) setExpanded(row.entry.path, !expanded.has(row.entry.path));
    else openInEditor(row.entry.path, preview);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (renaming || creating || event.target instanceof HTMLInputElement) return;
    const index = rows.findIndex((row) => row.entry.path === focused);
    const row = rows[index];
    const page = Math.max(1, Math.floor(viewport / rowHeight) - 1);
    const ctrl = event.ctrlKey || event.metaKey;
    const dir = targetDirOf(row ?? null, folder);
    const code = event.code;

    if (event.key === 'ArrowDown') focusRow(index + 1, event.shiftKey);
    else if (event.key === 'ArrowUp') focusRow(index < 0 ? 0 : index - 1, event.shiftKey);
    else if (event.key === 'PageDown') focusRow(index + page, event.shiftKey);
    else if (event.key === 'PageUp') focusRow(index - page, event.shiftKey);
    else if (event.key === 'Home') focusRow(0, event.shiftKey);
    else if (event.key === 'End') focusRow(rows.length - 1, event.shiftKey);
    else if (event.key === 'ArrowRight' && row?.entry.isDir) {
      if (!expanded.has(row.entry.path)) setExpanded(row.entry.path, true);
      else focusRow(index + 1, false);
    } else if (event.key === 'ArrowLeft' && row) {
      if (row.entry.isDir && expanded.has(row.entry.path)) setExpanded(row.entry.path, false);
      else
        focusRow(
          rows.findIndex((candidate) => candidate.entry.path === parentOf(row.entry.path)),
          false,
        );
    } else if (event.key === 'Enter' && row) activate(row, false);
    else if (event.key === ' ' && row) activate(row, true);
    else if (event.key === 'F2' && row) useExplorer.setState({ renaming: row.entry.path });
    else if (event.key === 'Delete') void deleteSelection();
    else if (ctrl && code === 'KeyA') useExplorer.setState({ selection: new Set(rows.map((candidate) => candidate.entry.path)) });
    else if (ctrl && code === 'KeyC') clipboardPut(false);
    else if (ctrl && code === 'KeyX') clipboardPut(true);
    else if (ctrl && code === 'KeyV') void clipboardPaste(dir);
    else if (event.shiftKey && event.altKey && code === 'KeyC') copyPaths(false);
    else if (event.shiftKey && event.altKey && code === 'KeyR' && row) reveal(row.entry.path);
    else return;
    event.preventDefault();
  };

  const onDragStart = (event: DragEvent, row: Row) => {
    if (!selection.has(row.entry.path)) select(row, rows, { ctrlKey: false, shiftKey: false, metaKey: false });
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(selectedPaths()));
    event.dataTransfer.effectAllowed = 'copyMove';
  };

  const allowDrop = (event: DragEvent, target: string, expandable: boolean) => {
    if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = event.ctrlKey ? 'copy' : 'move';
    if (useExplorer.getState().dropTarget === target) return;
    useExplorer.setState({ dropTarget: target });
    window.clearTimeout(expandTimer.current);
    if (expandable) expandTimer.current = window.setTimeout(() => setExpanded(target, true), AUTO_EXPAND_MS);
  };

  const onDrop = (event: DragEvent, target: string) => {
    window.clearTimeout(expandTimer.current);
    useExplorer.setState({ dropTarget: null });
    const raw = event.dataTransfer.getData(DRAG_TYPE);
    if (!raw) return;
    event.preventDefault();
    event.stopPropagation();
    void dropEntries(JSON.parse(raw) as string[], target, event.ctrlKey);
  };

  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
  const last = Math.min(items.length, Math.ceil((scrollTop + viewport) / rowHeight) + OVERSCAN);
  const cut = new Set(clipboard?.cut ? clipboard.paths : []);

  return (
    <div className="wb-side text-sideBar-foreground flex h-full flex-col overflow-hidden">
      <div className="text-sideBarSectionHeader-foreground h-row flex shrink-0 items-center justify-between pr-1 pl-3 text-[11px] font-semibold tracking-wide uppercase">
        <span className="truncate" title={folder}>
          {folderName(folder)}
        </span>
        <span className="text-descriptionForeground flex items-center">
          <ToolbarButton label="New File" onClick={() => startCreate(false)}>
            <FilePlus size={14} />
          </ToolbarButton>
          <ToolbarButton label="New Folder" onClick={() => startCreate(true)}>
            <FolderPlus size={14} />
          </ToolbarButton>
          <ToolbarButton label="Refresh" onClick={refreshExplorer}>
            <RefreshCw size={13} />
          </ToolbarButton>
          <ToolbarButton label="Collapse All" onClick={collapseAll}>
            <ChevronsDownUp size={14} />
          </ToolbarButton>
        </span>
      </div>
      <div
        ref={host}
        role="tree"
        tabIndex={0}
        data-testid="explorer-tree"
        className="min-h-0 flex-1 overflow-auto outline-none"
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        onKeyDown={onKeyDown}
        onFocus={() => setHasFocus(true)}
        onBlur={() => setHasFocus(false)}
        onContextMenu={(event) => {
          event.preventDefault();
          openContextMenu(event.clientX, event.clientY, rowMenu(null, folder, rows));
        }}
        onDragOver={(event) => allowDrop(event, folder, false)}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) useExplorer.setState({ dropTarget: null });
        }}
        onDrop={(event) => onDrop(event, folder)}
      >
        <div className="relative" style={{ height: items.length * rowHeight }}>
          <div className="absolute inset-x-0" style={{ top: first * rowHeight }}>
            {items.slice(first, last).map((item) => {
              if (item.kind === 'create' && creating) {
                return (
                  <TreeRow
                    key="create"
                    depth={item.depth}
                    expanded={creating.isDir ? false : undefined}
                    icon={<img src={creating.isDir ? folderIconUrl('', false) : fileIconUrl('')} alt="" className="size-4 shrink-0" />}
                  >
                    <InlineRenameInput defaultValue="" className="w-full" onCommit={(name) => void commitCreate(creating, name)} onCancel={() => useExplorer.setState({ creating: null })} />
                  </TreeRow>
                );
              }
              if (item.kind !== 'row') return null;
              const { row } = item;
              const { entry } = row;
              const open = entry.isDir && expanded.has(entry.path);
              const selected = selection.has(entry.path);
              const letter = row.ignored ? undefined : entry.isDir ? decorations.folders.get(entry.path) : decorations.files.get(entry.path);
              return (
                <TreeRow
                  key={entry.path}
                  role="treeitem"
                  depth={row.depth}
                  expanded={entry.isDir ? open : undefined}
                  loading={entry.isDir && open && loading.has(entry.path) && !children[entry.path]}
                  selected={selected}
                  inactive={selected && !hasFocus}
                  dimmed={row.ignored}
                  dragOver={dropTarget === entry.path}
                  draggable={renaming !== entry.path}
                  title={entry.path}
                  className={cut.has(entry.path) ? 'opacity-60' : undefined}
                  trailing={letter && !entry.isDir ? <span className={`w-3 shrink-0 text-center text-[11px] font-semibold ${LETTER_CLASS[letter]}`}>{letter}</span> : undefined}
                  icon={<img src={entry.isDir ? folderIconUrl(entry.name, open) : fileIconUrl(entry.name)} alt="" loading="lazy" className={`size-4 shrink-0 ${row.ignored ? 'opacity-50' : ''}`} />}
                  onClick={(event) => {
                    host.current?.focus({ preventScroll: true });
                    select(row, rows, event);
                    if (!event.ctrlKey && !event.shiftKey && !event.metaKey) activate(row, true);
                  }}
                  onDoubleClick={() => {
                    if (!entry.isDir) openInEditor(entry.path, false);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    openContextMenu(event.clientX, event.clientY, rowMenu(row, folder, rows));
                  }}
                  onDragStart={(event) => onDragStart(event, row)}
                  onDragOver={(event) => (entry.isDir ? allowDrop(event, entry.path, !open) : allowDrop(event, parentOf(entry.path), false))}
                  onDrop={(event) => onDrop(event, entry.isDir ? entry.path : parentOf(entry.path))}
                >
                  {renaming === entry.path ? (
                    <InlineRenameInput
                      defaultValue={entry.name}
                      className="w-full"
                      onCommit={(name) => void commitRename(entry.path, name)}
                      onCancel={() => useExplorer.setState({ renaming: null })}
                    />
                  ) : (
                    <span className={letter ? LETTER_CLASS[letter] : undefined}>{entry.name}</span>
                  )}
                </TreeRow>
              );
            })}
          </div>
        </div>
      </div>
      <OutlineSection />
    </div>
  );
}
