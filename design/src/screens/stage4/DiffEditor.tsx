import { Columns2, Rows2 } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { SERVICE_DIFF } from '../../mock/workspace';
import { DiffView } from '../../panels/DiffView';
import { ScmView } from '../../panels/ScmView';
import { sidebarView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { Segmented } from '../../ui';

function Page({ mode }: { mode: 'side' | 'inline' }) {
  return (
    <div className="bg-editor-background flex h-full flex-col">
      <div className="text-descriptionForeground flex h-8 shrink-0 items-center justify-between px-3 text-xs">
        <span>
          <span className="font-mono">HEAD</span> ↔ <span className="font-mono">Working Tree</span>
        </span>
        <span className="flex items-center gap-3">
          <span>
            <span className="text-gitDecoration-addedResourceForeground">+4</span> <span className="text-gitDecoration-deletedResourceForeground">−2</span>
          </span>
          <Segmented
            value={mode}
            onChange={(next) => {
              window.location.hash = `#/s4-3/${next}`;
            }}
            options={[
              { value: 'side', label: <Columns2 size={13} />, title: 'Side by side' },
              { value: 'inline', label: <Rows2 size={13} />, title: 'Inline' },
            ]}
          />
        </span>
      </div>
      <div className="min-h-0 flex-1">
        <DiffView rows={SERVICE_DIFF} lang="python" mode={mode} />
      </div>
    </div>
  );
}

export function DiffEditor({ state }: ScreenProps) {
  return (
    <Workbench
      activity="Source Control"
      sidebar={sidebarView('Source Control', <ScmView />)}
      panel={null}
      editors={[[{ id: 'diff', title: 'service.py (Working Tree)', node: <Page mode={state === 'inline' ? 'inline' : 'side'} />, actions: 'editor' }]]}
    />
  );
}
