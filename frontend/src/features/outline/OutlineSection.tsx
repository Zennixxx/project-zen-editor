import { ChevronDown, ChevronRight, ChevronsDownUp, LocateFixed } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useActiveEditor } from '../editor/activeEditor';
import { modelOf } from '../editor/documents';
import { jumpToSymbol, refreshOutline, useOutline } from './store';
import { findActiveSymbol, symbolTrailAt, SYMBOL_KIND_CLASS, SYMBOL_KIND_ICON, type OutlineSymbol } from './symbols';
import { IconButton, TreeRow } from '../../ui';

interface FlatSymbolItem {
  id: string;
  symbol: OutlineSymbol;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
}

export function OutlineSection(): ReactNode {
  const [collapsed, setCollapsed] = useState(false);
  const [followCursor, setFollowCursor] = useState(true);
  const [collapsedSymbols, setCollapsedSymbols] = useState<Set<string>>(() => new Set());

  const activePath = useActiveEditor((s) => s.path);
  const activeLine = useActiveEditor((s) => s.line);
  const activeColumn = useActiveEditor((s) => s.column);
  const activeLanguage = useActiveEditor((s) => s.language);

  const symbolsByPath = useOutline((s) => s.symbolsByPath);
  const loading = useOutline((s) => s.loading);

  const symbols = useMemo(() => (activePath ? symbolsByPath[activePath] ?? [] : []), [activePath, symbolsByPath]);

  // Keep symbols updated when active file changes or content edits occur
  const debounceTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!activePath) return;

    const update = () => {
      const model = modelOf(activePath);
      const text = model?.getValue() ?? '';
      void refreshOutline(activePath, text, activeLanguage);
    };

    update();

    const model = modelOf(activePath);
    if (!model) return;

    const listener = model.onDidChangeContent(() => {
      window.clearTimeout(debounceTimer.current);
      debounceTimer.current = window.setTimeout(update, 200);
    });

    return () => {
      window.clearTimeout(debounceTimer.current);
      listener.dispose();
    };
  }, [activePath, activeLanguage]);

  // Active symbol
  const activeSymbol = useMemo(() => {
    if (!symbols.length) return null;
    return findActiveSymbol(symbols, activeLine, activeColumn);
  }, [symbols, activeLine, activeColumn]);

  const autoExpandedKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!followCursor || !symbols.length) return keys;
    const trail = symbolTrailAt(symbols, activeLine, activeColumn);
    for (let i = 0; i < trail.length - 1; i++) {
      const sym = trail[i]!;
      keys.add(`${sym.name}:${sym.range.startLine}:${sym.range.startColumn}`);
    }
    return keys;
  }, [followCursor, symbols, activeLine, activeColumn]);

  const toggleSymbol = (id: string) => {
    setCollapsedSymbols((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const collapseAll = () => {
    const all = new Set<string>();
    const collect = (list: OutlineSymbol[]) => {
      for (const item of list) {
        if (item.children.length > 0) {
          all.add(`${item.name}:${item.range.startLine}:${item.range.startColumn}`);
          collect(item.children);
        }
      }
    };
    collect(symbols);
    setCollapsedSymbols(all);
  };

  const flatList = useMemo(() => {
    const list: FlatSymbolItem[] = [];
    const flatten = (items: OutlineSymbol[], depth: number) => {
      for (const symbol of items) {
        const id = `${symbol.name}:${symbol.range.startLine}:${symbol.range.startColumn}`;
        const hasChildren = symbol.children.length > 0;
        const isExpanded = !collapsedSymbols.has(id) || autoExpandedKeys.has(id);
        list.push({ id, symbol, depth, hasChildren, expanded: isExpanded });
        if (hasChildren && isExpanded) {
          flatten(symbol.children, depth + 1);
        }
      }
    };
    flatten(symbols, 0);
    return list;
  }, [symbols, collapsedSymbols, autoExpandedKeys]);

  return (
    <div className="flex flex-col border-t border-panel-border text-sideBar-foreground">
      {/* Section Header */}
      <div
        className="flex h-7 cursor-pointer select-none items-center justify-between px-2 text-[11px] font-bold uppercase tracking-wider text-descriptionForeground hover:bg-sideBarSectionHeader-background"
        onClick={() => setCollapsed(!collapsed)}
      >
        <div className="flex items-center gap-1">
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <span>Outline</span>
        </div>
        {!collapsed && (
          <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
            <IconButton
              size="sm"
              label={followCursor ? 'Follow Cursor: On' : 'Follow Cursor: Off'}
              className={followCursor ? 'text-foreground' : 'text-descriptionForeground opacity-60'}
              onClick={() => setFollowCursor(!followCursor)}
            >
              <LocateFixed size={12} />
            </IconButton>
            <IconButton size="sm" label="Collapse All" onClick={collapseAll}>
              <ChevronsDownUp size={12} />
            </IconButton>
          </div>
        )}
      </div>

      {/* Section Content */}
      {!collapsed && (
        <div className="min-h-0 flex-1 overflow-auto py-1">
          {flatList.length === 0 ? (
            <div className="px-4 py-2 text-xs text-descriptionForeground">{loading ? 'Loading symbols…' : 'No symbols found'}</div>
          ) : (
            flatList.map((item) => {
              const Icon = SYMBOL_KIND_ICON[item.symbol.kind];
              const tone = SYMBOL_KIND_CLASS[item.symbol.kind];
              const isSelected = activeSymbol === item.symbol;

              return (
                <TreeRow
                  key={item.id}
                  depth={item.depth}
                  expanded={item.hasChildren ? item.expanded : undefined}
                  selected={isSelected}
                  icon={<Icon size={14} className={`shrink-0 ${tone}`} />}
                  onClick={(e) => {
                    // If clicked on chevron area specifically vs text row
                    if (item.hasChildren && (e.target as HTMLElement).closest('.lucide-chevron-right')) {
                      toggleSymbol(item.id);
                      return;
                    }
                    if (activePath) {
                      void jumpToSymbol(activePath, item.symbol);
                    }
                  }}
                  onDoubleClick={() => {
                    if (item.hasChildren) toggleSymbol(item.id);
                  }}
                  title={item.symbol.detail ? `${item.symbol.name} (${item.symbol.detail})` : item.symbol.name}
                  trailing={item.symbol.detail ? <span className="text-[10px] text-descriptionForeground opacity-75">{item.symbol.detail}</span> : undefined}
                >
                  {item.symbol.name}
                </TreeRow>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
