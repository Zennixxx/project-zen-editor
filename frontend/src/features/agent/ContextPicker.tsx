import { Folder } from 'lucide-react';
import { useEffect, useState, type KeyboardEvent } from 'react';
import { fileIconUrl } from '../../icons/fileIcons';
import { quickOpen, refreshFileIndex, type QuickOpenItem } from '../../services/search';
import { currentConfig } from '../../store/config';
import { useWorkspace } from '../../store/workspace';
import { Hits, QuickPick, type QuickPickItem } from '../../workbench/QuickPick';
import { baseName } from '../explorer/store';
import { folderCandidates, folderItem, fileItem } from './context';
import { addChip } from './store';
import type { ContextItem } from '../../services/agent';

const MAX_RESULTS = 60;
const FOLDER_SCAN = 400;
const DEBOUNCE_MS = 30;

interface Row {
  item: ContextItem;
  quick: QuickPickItem;
}

function fileRow(file: QuickOpenItem): Row {
  const name = baseName(file.rel);
  const nameStart = [...file.rel].length - [...name].length;
  const hits = file.hits ?? [];
  const dir = file.rel.slice(0, Math.max(0, file.rel.length - name.length - 1));
  return {
    item: fileItem(file.path),
    quick: {
      icon: <img src={fileIconUrl(name)} alt="" className="size-4 shrink-0" />,
      label: <Hits text={name} hits={new Set(hits.filter((hit) => hit >= nameStart).map((hit) => hit - nameStart))} />,
      description: dir ? <Hits text={dir} hits={new Set(hits.filter((hit) => hit < nameStart))} /> : undefined,
    },
  };
}

/** Quick pick over the workspace's file index that attaches a file or folder to the message. */
export function ContextPicker({ kind, onClose }: { kind: 'file' | 'folder'; onClose: () => void }) {
  const folder = useWorkspace((state) => state.folder);
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [rows, setRows] = useState<Row[]>([]);

  useEffect(() => {
    void refreshFileIndex(currentConfig().filesExclude);
  }, []);

  useEffect(() => {
    if (!folder) return;
    let current = true;
    const timer = window.setTimeout(() => {
      const excludes = currentConfig().filesExclude;
      void quickOpen(text, kind === 'file' ? MAX_RESULTS : FOLDER_SCAN, excludes).then((files) => {
        if (!current) return;
        setActive(0);
        if (kind === 'file') {
          setRows(files.map(fileRow));
          return;
        }
        setRows(
          folderCandidates(files, text, MAX_RESULTS).map((candidate) => ({
            item: folderItem(candidate.path),
            quick: { icon: <Folder size={14} className="text-descriptionForeground shrink-0" />, label: baseName(candidate.rel), description: candidate.rel },
          })),
        );
      });
    }, DEBOUNCE_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [text, kind, folder]);

  const pick = (index: number) => {
    const row = rows[index];
    if (!row) return;
    addChip(row.item);
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') onClose();
    else if (event.key === 'Enter') pick(active);
    else if (event.key === 'ArrowDown') setActive((i) => Math.min(i + 1, rows.length - 1));
    else if (event.key === 'ArrowUp') setActive((i) => Math.max(i - 1, 0));
    else return;
    event.preventDefault();
  };

  return (
    <div className="absolute inset-0 z-50" onMouseDown={onClose}>
      <div onMouseDown={(event) => event.stopPropagation()}>
        <QuickPick
          value={text}
          placeholder={folder ? (kind === 'file' ? 'Attach a file' : 'Attach a folder') : 'Open a folder first'}
          items={rows.map((row) => row.quick)}
          active={active}
          empty={kind === 'file' ? 'No matching files' : 'No matching folders'}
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
