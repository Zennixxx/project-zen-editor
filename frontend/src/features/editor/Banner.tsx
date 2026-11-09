import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '../../ui';
import { resolveConflict } from './editors';

export function Banner({ tone, children, actions }: { tone: 'warning' | 'error'; children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="bg-editorWidget-background border-editorWidget-border flex h-8 shrink-0 items-center gap-2 border-y px-3 text-xs">
      <TriangleAlert size={14} className={tone === 'error' ? 'text-editorError-foreground' : 'text-editorWarning-foreground'} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {actions}
    </div>
  );
}

function Action({ path, choice, label }: { path: string; choice: 'compare' | 'overwrite' | 'reload'; label: string }) {
  return (
    <Button variant="ghost" className="h-6" onClick={() => void resolveConflict(path, choice)}>
      {label}
    </Button>
  );
}

/** Stays up after the conflict dialog, so the decision can be made later. `compare` hides the action inside the compare view. */
export function ConflictBanner({ path, compare = true }: { path: string; compare?: boolean }) {
  return (
    <Banner
      tone="error"
      actions={
        <>
          {compare && <Action path={path} choice="compare" label="Compare" />}
          <Action path={path} choice="overwrite" label="Overwrite" />
          <Action path={path} choice="reload" label="Reload" />
        </>
      }
    >
      This file changed on disk and has unsaved changes.
    </Banner>
  );
}
