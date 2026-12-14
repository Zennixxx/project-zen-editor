import { Play } from 'lucide-react';
import { runDefault } from './run';
import { runTitle } from './model';
import { useRunTasks } from './store';

/** ▶ in the editor title: runs the file of its tab, or the default task. */
export function RunButton({ path }: { path: string }) {
  const tasks = useRunTasks((state) => state.tasks);
  const title = runTitle(path, tasks);
  if (!title) return null;
  return (
    <button type="button" title={title} className="wb-iconbtn text-success-foreground" onClick={() => void runDefault(path)}>
      <Play size={15} />
    </button>
  );
}
