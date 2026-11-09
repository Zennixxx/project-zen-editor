import { GitBranch, RefreshCw } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { Workbench } from '../../shell/Workbench';
import { Spinner } from '../../ui';

const STATUS: Record<string, { branch: string; sync: React.ReactNode }> = {
  clean: { branch: 'main', sync: <RefreshCw size={12} /> },
  ahead: { branch: 'feature/retry-metrics*', sync: <><RefreshCw size={12} /> 3↓ 5↑</> },
  syncing: { branch: 'main*', sync: <><Spinner size={12} className="text-statusBar-foreground" /> Pushing…</> },
};

export function StatusBarGit({ state }: ScreenProps) {
  const status = STATUS[state] ?? STATUS.clean;
  return (
    <Workbench
      status={{
        branch: (
          <>
            <GitBranch size={13} /> {status?.branch}
          </>
        ),
        sync: status?.sync,
      }}
    />
  );
}
