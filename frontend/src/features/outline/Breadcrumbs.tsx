import { ChevronRight, FileCode, Folder } from 'lucide-react';
import { useMemo, type MouseEvent, type ReactNode } from 'react';
import { readConfig } from '../../store/config';
import { openContextMenu } from '../../store/overlays';
import { useSettings } from '../../store/settings';
import { useWorkspace } from '../../store/workspace';
import type { MenuEntry } from '../../ui';
import { useActiveEditor } from '../editor/activeEditor';
import { relativeTo } from '../explorer/store';
import { jumpToSymbol, useOutline } from './store';
import { symbolTrailAt, SYMBOL_KIND_CLASS, SYMBOL_KIND_ICON, type OutlineSymbol } from './symbols';

export function Breadcrumbs({ path }: { path: string }): ReactNode {
  const sources = useSettings((s) => s.sources);
  const breadcrumbsEnabled = useMemo(() => readConfig(sources).breadcrumbsEnabled, [sources]);

  const folder = useWorkspace((s) => s.folder);
  const activeLine = useActiveEditor((s) => s.line);
  const activeColumn = useActiveEditor((s) => s.column);

  const fileSymbols = useOutline((s) => s.symbolsByPath[path]);

  const trail = useMemo(() => {
    if (!fileSymbols?.length) return [];
    return symbolTrailAt(fileSymbols, activeLine, activeColumn);
  }, [fileSymbols, activeLine, activeColumn]);

  const pathSegments = useMemo(() => {
    if (!path) return [];
    const relative = folder ? relativeTo(folder, path) : path;
    return relative.split(/[\\/]/).filter(Boolean);
  }, [folder, path]);

  if (!breadcrumbsEnabled || !path) {
    return null;
  }

  const handleSymbolClick = (e: MouseEvent, index: number) => {
    e.preventDefault();
    e.stopPropagation();

    // Sibling symbols:
    // If index === 0, siblings are fileSymbols (root list).
    // If index > 0, siblings are trail[index - 1].children.
    const siblings: OutlineSymbol[] = index === 0 ? (fileSymbols ?? []) : (trail[index - 1]?.children ?? []);

    if (!siblings.length) return;

    const entries: MenuEntry[] = siblings.map((sibling) => {
      const Icon = SYMBOL_KIND_ICON[sibling.kind];
      const tone = SYMBOL_KIND_CLASS[sibling.kind];
      return {
        label: sibling.name,
        icon: <Icon size={13} className={tone} />,
        onSelect: () => {
          void jumpToSymbol(path, sibling);
        },
      };
    });

    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    openContextMenu(rect.left, rect.bottom + 2, entries);
  };

  return (
    <div className="flex h-6 select-none items-center overflow-x-auto overflow-y-hidden border-b border-panel-border bg-editor-background px-2 text-[11px] text-descriptionForeground">
      {/* Path segments */}
      {pathSegments.map((segment, i) => {
        const isLast = i === pathSegments.length - 1;
        return (
          <div key={i} className="flex shrink-0 items-center gap-1">
            {i > 0 && <ChevronRight size={12} className="shrink-0 opacity-40" />}
            <span className="flex items-center gap-1 px-1 py-0.5 rounded hover:bg-list-hoverBackground hover:text-foreground">
              {isLast ? <FileCode size={12} className="shrink-0 opacity-70" /> : <Folder size={12} className="shrink-0 opacity-70" />}
              <span>{segment}</span>
            </span>
          </div>
        );
      })}

      {/* Symbol trail */}
      {trail.map((symbol, i) => {
        const Icon = SYMBOL_KIND_ICON[symbol.kind];
        const tone = SYMBOL_KIND_CLASS[symbol.kind];
        return (
          <div key={`${symbol.name}-${i}`} className="flex shrink-0 items-center gap-1">
            <ChevronRight size={12} className="shrink-0 opacity-40" />
            <button
              type="button"
              className="flex items-center gap-1 rounded px-1 py-0.5 text-foreground hover:bg-list-hoverBackground"
              onClick={(e) => handleSymbolClick(e, i)}
              title={`Click to show siblings at this level (${symbol.name})`}
            >
              <Icon size={12} className={`shrink-0 ${tone}`} />
              <span className="font-medium">{symbol.name}</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
