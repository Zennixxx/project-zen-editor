import { AlertTriangle, CircleX, GitBranch, PanelBottom, PanelLeft, PanelRight, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { useDesign, type LayoutOptions } from '../app/store';

export function StatusItem({ children, title, active }: { children: ReactNode; title?: string; active?: boolean }) {
  return (
    <button type="button" title={title} data-force={active ? 'hover' : undefined} className="wb-status-item flex items-center gap-1 px-2 whitespace-nowrap">
      {children}
    </button>
  );
}

/** Every value is optional; `null` hides an item, for example when no folder is open. */
export interface StatusProps {
  branch?: ReactNode | null;
  sync?: ReactNode | null;
  problems?: { errors: number; warnings: number } | null;
  /** Extra items after the defaults on the left. */
  left?: ReactNode;
  /** Extra items before the defaults on the right. */
  right?: ReactNode;
  position?: string | null;
  indent?: string | null;
  encoding?: ReactNode | null;
  eol?: ReactNode | null;
  language?: ReactNode | null;
}

export const NO_FOLDER_STATUS: StatusProps = { branch: null, sync: null, problems: null, position: null, indent: null, encoding: null, eol: null, language: null };

function Slot({ value, fallback, title }: { value: ReactNode | null | undefined; fallback: ReactNode; title?: string }) {
  if (value === null) return null;
  return <StatusItem title={title}>{value ?? fallback}</StatusItem>;
}

/** The dock toggles live here, next to branch and problems. */
export function StatusBar({ layout, branch, sync, problems, left, right, position, indent, encoding, eol, language }: StatusProps & { layout: LayoutOptions }) {
  const toggle = (patch: Partial<LayoutOptions>) => {
    const store = useDesign.getState();
    store.set({ layout: { ...store.layout, ...patch } });
  };
  const count = problems === undefined ? { errors: 1, warnings: 2 } : problems;

  return (
    <div className="wb-status h-statusbar flex shrink-0 items-center justify-between text-xs">
      <div className="flex h-full items-center">
        <button type="button" title="Toggle sidebar" className="wb-status-item flex items-center px-2" data-off={!layout.sidebarOpen || undefined} onClick={() => toggle({ sidebarOpen: !layout.sidebarOpen })}>
          <PanelLeft size={14} />
        </button>
        <button type="button" title="Toggle panel" className="wb-status-item flex items-center px-2" data-off={!layout.panelOpen || undefined} onClick={() => toggle({ panelOpen: !layout.panelOpen })}>
          <PanelBottom size={14} />
        </button>
        <button type="button" title="Toggle AI agent" className="wb-status-item flex items-center px-2" data-off={!layout.agent || undefined} onClick={() => toggle({ agent: !layout.agent })}>
          <PanelRight size={14} />
        </button>
        <Slot
          title="Branch"
          value={branch}
          fallback={
            <>
              <GitBranch size={13} /> main*
            </>
          }
        />
        <Slot
          title="Sync"
          value={sync}
          fallback={
            <>
              <RefreshCw size={12} /> 1↓ 2↑
            </>
          }
        />
        {count && (
          <StatusItem title="Problems">
            <CircleX size={13} /> {count.errors} <AlertTriangle size={13} /> {count.warnings}
          </StatusItem>
        )}
        {left}
      </div>
      <div className="flex h-full items-center">
        {right}
        <Slot value={position} fallback="Ln 32, Col 9" />
        <Slot value={indent} fallback="Spaces: 4" />
        <Slot value={encoding} fallback="UTF-8" />
        <Slot value={eol} fallback="CRLF" />
        <Slot value={language} fallback="Python 3.12 (.venv)" />
      </div>
    </div>
  );
}
