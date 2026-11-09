import type { DockviewApi } from 'dockview-react';
import { useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { ScreenProps } from '../../app/screen';
import { fileIconUrl } from '../../shell/icons/fileIcons';
import { Workbench } from '../../shell/Workbench';

const TAB_HEIGHT = 'var(--zen-size-tab)';
const TAB_LINE_LEFT = 116;

const TARGETS: Record<string, { panel: string; zone: CSSProperties }> = {
  center: { panel: 'service.py', zone: { inset: `${TAB_HEIGHT} 0 0 0` } },
  right: { panel: 'service.py', zone: { top: TAB_HEIGHT, right: 0, bottom: 0, width: '50%' } },
  bottom: { panel: 'routes.ts', zone: { right: 0, bottom: 0, left: 0, height: '45%' } },
  sidebar: { panel: 'explorer', zone: { inset: `${TAB_HEIGHT} 0 0 0` } },
  panel: { panel: 'terminal', zone: { inset: `${TAB_HEIGHT} 0 0 0` } },
};

function DropOverlay({ api, state }: { api: DockviewApi; state: string }) {
  const target = TARGETS[state];
  const element = api.getPanel(target?.panel ?? 'service.py')?.group.element;
  if (!element) return null;
  return createPortal(
    <>
      {target ? <div className="wb-drop" style={target.zone} /> : <div className="wb-drop-line top-0" style={{ left: TAB_LINE_LEFT, height: TAB_HEIGHT }} />}
      <div className="bg-tab-activeBackground border-editorWidget-border shadow-float absolute top-1/2 left-1/2 z-30 flex h-7 items-center gap-1.5 rounded-md border px-3 opacity-90">
        <img src={fileIconUrl('README.md')} alt="" className="size-4" />
        README.md
      </div>
    </>,
    element,
  );
}

export function Docking({ state }: ScreenProps) {
  const [api, setApi] = useState<DockviewApi | null>(null);
  return (
    <>
      <Workbench onReady={setApi} />
      {api && <DropOverlay api={api} state={state} />}
    </>
  );
}
