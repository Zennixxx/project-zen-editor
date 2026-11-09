import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { fileIconUrl } from '../../icons/fileIcons';
import { quickOpen, refreshFileIndex, type QuickOpenItem } from '../../services/search';
import { currentConfig } from '../../store/config';
import { useLayout } from '../../store/layout';
import { useWorkspace } from '../../store/workspace';
import { Hits, QuickPick, type QuickPickItem } from '../../workbench/QuickPick';
import { baseName, relativeTo } from '../explorer/store';
import { openFile } from '../editor/editors';
import { recentFiles } from '../editor/session';

const MAX_RESULTS = 60;
const DEBOUNCE_MS = 30;

interface Parsed {
  query: string;
  line: number;
  column: number;
}

/** Splits `file:12:3` into the file query and the place to jump to. */
export function parseQuery(text: string): Parsed {
  const match = /^(.*?)(?::(\d+))?(?::(\d+))?$/.exec(text.trim());
  return { query: match?.[1] ?? '', line: Number(match?.[2] ?? 0), column: Number(match?.[3] ?? 0) };
}

function toRow(item: QuickOpenItem, group?: string): QuickPickItem {
  const name = baseName(item.rel);
  const nameStart = [...item.rel].length - [...name].length;
  const hits = item.hits ?? [];
  const nameHits = new Set(hits.filter((hit) => hit >= nameStart).map((hit) => hit - nameStart));
  const dir = item.rel.slice(0, Math.max(0, item.rel.length - name.length - 1));
  return {
    group,
    icon: <img src={fileIconUrl(name)} alt="" className="size-4 shrink-0" />,
    label: <Hits text={name} hits={nameHits} />,
    description: dir ? <Hits text={dir} hits={new Set(hits.filter((hit) => hit < nameStart))} /> : undefined,
  };
}

export function QuickOpen() {
  const folder = useWorkspace((state) => state.folder);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [results, setResults] = useState<QuickOpenItem[]>([]);
  const request = useRef(0);
  const parsed = useMemo(() => parseQuery(text), [text]);

  const recents = useMemo<QuickOpenItem[]>(
    () => (parsed.query ? [] : recentFiles().map((path) => ({ path, rel: folder && path.startsWith(folder) ? relativeTo(folder, path) : path, hits: [] }))),
    [parsed.query, folder],
  );
  const recentSet = useMemo(() => new Set(recents.map((item) => item.path)), [recents]);
  const others = useMemo(() => results.filter((item) => !recentSet.has(item.path)), [results, recentSet]);
  const all = useMemo(() => [...recents, ...others], [recents, others]);

  const close = () => useLayout.setState({ quickOpenOpen: false });

  useEffect(() => {
    void refreshFileIndex(currentConfig().filesExclude);
  }, []);

  useEffect(() => {
    if (!folder) return;
    const id = ++request.current;
    const timer = window.setTimeout(() => {
      void quickOpen(parsed.query, MAX_RESULTS, currentConfig().filesExclude).then((items) => {
        if (id !== request.current) return;
        setResults(items);
        setActive(0);
      });
    }, DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [parsed.query, folder]);

  const pick = (index: number) => {
    const item = all[index];
    if (!item) return;
    close();
    void openFile(item.path, { position: parsed.line > 0 ? { line: parsed.line, column: Math.max(parsed.column, 1), length: 0 } : undefined });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') close();
    else if (event.key === 'Enter') pick(active);
    else if (event.key === 'ArrowDown') setActive((i) => Math.min(i + 1, all.length - 1));
    else if (event.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0));
    else return;
    event.preventDefault();
  };

  const items = [
    ...recents.map((item, i) => toRow(item, i === 0 ? 'Recently opened' : undefined)),
    ...others.map((item, i) => toRow(item, i === 0 && recents.length > 0 ? 'File results' : undefined)),
  ];

  return (
    <div className="absolute inset-0 z-50" onMouseDown={close}>
      <div onMouseDown={(event) => event.stopPropagation()}>
        <QuickPick
          value={text}
          placeholder={folder ? 'Search files by name (append :line to jump)' : 'Open a folder to search its files'}
          items={items}
          active={active}
          empty="No matching files"
          onChange={(value) => {
            setText(value);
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
