import { ChevronRight, ChevronsDownUp, Replace, RefreshCw, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { replaceInFiles, replaceInText } from '../../services/search';
import { popoutParams } from '../../services/window';
import { fileIconUrl } from '../../icons/fileIcons';
import { notify } from '../../store/notifications';
import { showDialog } from '../../store/overlays';
import { useWorkspace } from '../../store/workspace';
import { SIZES } from '../../theme/sizes';
import { Badge, IconButton, Input, ListRow, cn } from '../../ui';
import type { SearchFile } from '../../services/events';
import { openInEditor } from '../explorer/actions';
import { baseName } from '../explorer/store';
import { dirtyPaths, modelOf } from '../editor/documents';
import { clearSearch, collapseAllFiles, currentQuery, runSearch, toggleFile, useSearch } from './store';

const DEBOUNCE_MS = 250;
const OVERSCAN = 10;
const rowHeight = SIZES.listRow;

type SearchMatch = NonNullable<SearchFile['matches']>[number];
type Row = { kind: 'file'; file: SearchFile } | { kind: 'match'; file: SearchFile; match: SearchMatch };

function Toggle({ label, text, pressed, onClick }: { label: string; text: string; pressed: boolean; onClick: () => void }) {
  return (
    <IconButton label={label} pressed={pressed} size="sm" className="size-5 font-mono text-[10px]" onClick={onClick}>
      {text}
    </IconButton>
  );
}

function ToolbarButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <IconButton label={label} size="sm" onClick={onClick}>
      {children}
    </IconButton>
  );
}

function previewReplacement(match: string, replacement: string, query: string, regex: boolean, matchCase: boolean): string {
  if (!regex) return replacement;
  try {
    return match.replace(new RegExp(query, matchCase ? 'u' : 'iu'), replacement);
  } catch {
    return replacement;
  }
}

/** Open buffers with unsaved edits are changed in the editor; everything else on disk. */
async function replaceAll(files: SearchFile[]): Promise<void> {
  const { replacement } = useSearch.getState();
  const total = files.reduce((sum, file) => sum + (file.matches?.length ?? 0), 0);
  const confirmed = await showDialog('Replace All', <p>{`Replace ${total} occurrences in ${files.length} files with '${replacement}'?`}</p>, [
    { label: 'Cancel', value: false },
    { label: 'Replace', value: true, variant: 'primary' },
  ]);
  if (!confirmed) return;

  const query = currentQuery();
  const dirty = new Set(popoutParams() ? [] : dirtyPaths());
  let replaced = 0;
  try {
    for (const file of files) {
      const model = dirty.has(file.path) ? modelOf(file.path) : null;
      if (!model) continue;
      const result = await replaceInText(query, replacement, model.getValue());
      if (result.replacements > 0) model.pushEditOperations([], [{ range: model.getFullModelRange(), text: result.text }], () => null);
      replaced += result.replacements;
    }
    const onDisk = await replaceInFiles(
      query,
      replacement,
      files.map((file) => file.path).filter((path) => !dirty.has(path)),
    );
    replaced += onDisk.replacements;
    if (onDisk.errors?.length) notify('warning', `${onDisk.errors.length} files were not changed`, onDisk.errors[0]);
    notify('success', `Replaced ${replaced} occurrences`);
  } catch (error) {
    notify('error', 'Replace failed', String(error).replace(/^Error: /, ''));
  }
  void runSearch();
}

export function SearchView() {
  const folder = useWorkspace((state) => state.folder);
  const search = useSearch();
  const host = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(0);
  const skipFirst = useRef(true);

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setViewport(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // Remounting the view (sidebar activity switch) must not rerun the last search.
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    const timer = window.setTimeout(() => void runSearch(), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [search.text, search.include, search.exclude, search.regex, search.matchCase, search.wholeWord]);

  const rows = useMemo<Row[]>(() => {
    const list: Row[] = [];
    for (const file of search.files) {
      list.push({ kind: 'file', file });
      if (!search.collapsed.has(file.path)) for (const match of file.matches ?? []) list.push({ kind: 'match', file, match });
    }
    return list;
  }, [search.files, search.collapsed]);

  const total = search.files.reduce((sum, file) => sum + (file.matches?.length ?? 0), 0);
  const first = Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scrollTop + viewport) / rowHeight) + OVERSCAN);
  const set = (patch: Partial<typeof search>) => useSearch.setState(patch);
  const replacing = search.showReplace && search.replacement !== '';

  let summary = '';
  if (search.error) summary = search.error;
  else if (search.running) summary = total > 0 ? `${total} results so far…` : 'Searching…';
  else if (search.text) summary = total === 0 ? 'No results' : `${total} results in ${search.files.length} files${search.truncated ? ' (limit reached)' : ''}`;

  return (
    <div className="wb-side text-sideBar-foreground flex h-full flex-col overflow-hidden">
      <div className="text-sideBarSectionHeader-foreground h-row flex shrink-0 items-center justify-end pr-1 pl-3">
        <span className="text-descriptionForeground flex items-center">
          <ToolbarButton label="Toggle Replace" onClick={() => set({ showReplace: !search.showReplace })}>
            <Replace size={13} />
          </ToolbarButton>
          <ToolbarButton label="Refresh" onClick={() => void runSearch()}>
            <RefreshCw size={13} />
          </ToolbarButton>
          <ToolbarButton label="Collapse All" onClick={collapseAllFiles}>
            <ChevronsDownUp size={14} />
          </ToolbarButton>
          <ToolbarButton label="Clear" onClick={clearSearch}>
            <X size={14} />
          </ToolbarButton>
        </span>
      </div>
      <div className="flex shrink-0 flex-col gap-1.5 px-3 pt-1 pb-2">
        <Input
          autoFocus
          value={search.text}
          placeholder="Search"
          disabled={!folder}
          aria-invalid={search.error !== '' || undefined}
          onChange={(event) => set({ text: event.target.value })}
          onKeyDown={(event) => event.key === 'Enter' && void runSearch()}
          trailing={
            <>
              <Toggle label="Match Case" text="Aa" pressed={search.matchCase} onClick={() => set({ matchCase: !search.matchCase })} />
              <Toggle label="Match Whole Word" text="ab" pressed={search.wholeWord} onClick={() => set({ wholeWord: !search.wholeWord })} />
              <Toggle label="Use Regular Expression" text=".*" pressed={search.regex} onClick={() => set({ regex: !search.regex })} />
            </>
          }
        />
        {search.showReplace && (
          <Input
            value={search.replacement}
            placeholder="Replace"
            onChange={(event) => set({ replacement: event.target.value })}
            trailing={
              <IconButton label="Replace All" size="sm" className="size-5" disabled={search.files.length === 0} onClick={() => void replaceAll(search.files)}>
                <Replace size={12} />
              </IconButton>
            }
          />
        )}
        <Input value={search.include} placeholder="files to include" className="opacity-80" onChange={(event) => set({ include: event.target.value })} />
        <Input value={search.exclude} placeholder="files to exclude" className="opacity-80" onChange={(event) => set({ exclude: event.target.value })} />
        <div className={cn('min-h-4 text-xs', search.error ? 'text-errorForeground' : 'text-descriptionForeground')}>{summary}</div>
      </div>
      <div ref={host} className="min-h-0 flex-1 overflow-auto" onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
        <div className="relative" style={{ height: rows.length * rowHeight }}>
          <div className="absolute inset-x-0" style={{ top: first * rowHeight }}>
            {rows.slice(first, last).map((row) => {
              if (row.kind === 'file') {
                const name = baseName(row.file.path);
                const dir = row.file.rel.slice(0, Math.max(0, row.file.rel.length - name.length - 1));
                return (
                  <ListRow
                    key={row.file.path}
                    leading={
                      <>
                        <ChevronRight size={14} className={cn('text-descriptionForeground shrink-0', !search.collapsed.has(row.file.path) && 'rotate-90')} />
                        <img src={fileIconUrl(name)} alt="" className="size-4 shrink-0" />
                      </>
                    }
                    trailing={<Badge tone="neutral">{row.file.matches?.length ?? 0}</Badge>}
                    onClick={() => toggleFile(row.file.path)}
                  >
                    {name} <span className="text-descriptionForeground ml-1 text-xs">{dir}</span>
                  </ListRow>
                );
              }
              const { match, file } = row;
              return (
                <ListRow
                  key={`${file.path}:${match.line}:${match.column}`}
                  indent={28}
                  className="text-xs"
                  title={`${file.rel}:${match.line}`}
                  onClick={() => openInEditor(file.path, true, { line: match.line, column: match.column, length: match.length })}
                  onDoubleClick={() => openInEditor(file.path, false, { line: match.line, column: match.column, length: match.length })}
                >
                  <span className="font-mono whitespace-pre">
                    <span className="text-descriptionForeground">{match.before}</span>
                    {replacing ? (
                      <>
                        <span className="bg-diffEditor-removedTextBackground line-through">{match.text}</span>
                        <span className="bg-diffEditor-insertedTextBackground">{previewReplacement(match.text, search.replacement, search.text, search.regex, search.matchCase)}</span>
                      </>
                    ) : (
                      <span className="bg-editor-findMatchHighlightBackground">{match.text}</span>
                    )}
                    <span className="text-descriptionForeground">{match.after}</span>
                  </span>
                </ListRow>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
