import { GitBranch, RefreshCw } from 'lucide-react';
import { Spinner } from '../../ui';
import { pickBranch } from './commands';
import { isGitRepo, sync, useScm } from './store';

const SYNC_LABELS: Record<string, string> = { push: 'Pushing…', pull: 'Pulling…', fetch: 'Fetching…', Push: 'Pushing…', Pull: 'Pulling…', Fetch: 'Fetching…' };

/** Branch and sync items of the status bar; hidden outside a repository. */
export function GitStatusItems() {
  const git = useScm((state) => state.git);
  const busy = useScm((state) => state.busy);
  const dirty = useScm((state) => state.groups.staged.length + state.groups.unstaged.length + state.groups.untracked.length + state.groups.conflict.length > 0);
  if (!isGitRepo(git)) return null;

  const running = SYNC_LABELS[git.syncing] ?? (busy ? SYNC_LABELS[busy] : undefined);
  const counts = [git.behind > 0 && `${git.behind}↓`, git.ahead > 0 && `${git.ahead}↑`].filter(Boolean).join(' ');
  return (
    <>
      <button type="button" title="Switch branch" className="wb-status-item flex items-center gap-1 px-2 whitespace-nowrap" onClick={() => void pickBranch()}>
        <GitBranch size={13} /> {git.branch || git.head || 'No commits'}
        {dirty && '*'}
      </button>
      <button
        type="button"
        title={running ?? (git.upstream ? `Sync with ${git.upstream}` : 'Publish branch')}
        className="wb-status-item flex items-center gap-1 px-2 whitespace-nowrap"
        onClick={() => void sync()}
      >
        {running ? (
          <>
            <Spinner size={12} className="text-statusBar-foreground" /> {running}
          </>
        ) : (
          <>
            <RefreshCw size={12} /> {counts}
          </>
        )}
      </button>
    </>
  );
}
