import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { CodeView, type CodeDecorations } from '../app/CodeView';
import { EDITOR_FILES } from '../mock/files';
import { fileIconUrl } from '../shell/icons/fileIcons';

export function Breadcrumbs({ path, symbol }: { path: string; symbol?: string }) {
  const segments = path.split('/');
  return (
    <div className="text-descriptionForeground flex h-6 shrink-0 items-center gap-1 px-3 text-xs">
      {segments.map((segment, i) => (
        <span key={segment} className="flex items-center gap-1">
          {i > 0 && <ChevronRight size={12} className="opacity-60" />}
          {i === segments.length - 1 && <img src={fileIconUrl(segment)} alt="" className="size-3.5" />}
          <span className={i === segments.length - 1 ? 'text-foreground' : ''}>{segment}</span>
        </span>
      ))}
      {symbol && (
        <span className="flex items-center gap-1">
          <ChevronRight size={12} className="opacity-60" />
          {symbol}
        </span>
      )}
    </div>
  );
}

interface Props extends CodeDecorations {
  file: string;
  /** Shown between the breadcrumbs and the code. */
  banner?: ReactNode;
  symbol?: string;
}

export function EditorPanel({ file: name, banner, symbol, activeLine, ...decorations }: Props) {
  const file = EDITOR_FILES[name];
  if (!file) return null;

  return (
    <div className="bg-editor-background flex h-full flex-col">
      <Breadcrumbs path={file.path} symbol={symbol} />
      {banner}
      <div className="min-h-0 flex-1">
        <CodeView code={file.code} lang={file.lang} activeLine={activeLine === undefined ? file.activeLine : activeLine} {...decorations} />
      </div>
    </div>
  );
}
