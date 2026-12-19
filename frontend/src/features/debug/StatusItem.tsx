import { Bug } from 'lucide-react';
import { executeCommand } from '../../commands/registry';
import { useDebug } from './store';

export function DebugStatusItem() {
  const state = useDebug((s) => s.snapshot.state);
  const configName = useDebug((s) => s.snapshot.configName);
  if (state === 'idle') return null;

  const paused = state === 'paused';
  return (
    <button
      type="button"
      title={`Debug session: ${configName || 'Debugging'} (${state})`}
      className="wb-status-item flex items-center gap-1 px-2 whitespace-nowrap"
      onClick={() => executeCommand('workbench.view.debug')}
    >
      <Bug size={13} className={paused ? 'text-debug-pausedForeground' : 'text-debug-continueForeground'} />
      <span>{configName || 'Debugging'}</span>
    </button>
  );
}
