import { create } from 'zustand';
import { EVENTS, onEvent } from '../../services/events';
import { readFile, setWatched } from '../../services/files';
import { useWorkspace } from '../../store/workspace';
import { joinPath, parseTasks, samePath, type ParsedTasks } from './model';

export const useRunTasks = create<ParsedTasks>(() => ({ tasks: [], problems: [] }));

const WATCH_OWNER = 'run';
const RELOAD_DELAY_MS = 150;

const zenDir = (folder: string): string => joinPath(folder, '.zen');

/** Reads `.zen/tasks.json`; a missing file is an empty task list. */
export async function loadTasks(): Promise<ParsedTasks> {
  const { folder } = useWorkspace.getState();
  let parsed: ParsedTasks = { tasks: [], problems: [] };
  if (folder) {
    try {
      parsed = parseTasks((await readFile(joinPath(zenDir(folder), 'tasks.json'))).text);
    } catch {
      // No tasks file (or an unreadable one) means no tasks.
    }
  }
  useRunTasks.setState(parsed);
  return parsed;
}

/** Loads the tasks and keeps them current while the file changes. Returns the cleanup function. */
export function followTasks(): () => void {
  const { folder } = useWorkspace.getState();
  if (!folder) return () => undefined;
  const watch = () => void setWatched(WATCH_OWNER, [folder, zenDir(folder)]).catch((error: unknown) => console.error('watch tasks', error));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const reload = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void loadTasks();
      watch();
    }, RELOAD_DELAY_MS);
  };
  watch();
  void loadTasks();
  const stop = onEvent(EVENTS.filesChanged, ({ dirs }) => {
    // The folder itself reports the creation of `.zen`; the directory reports edits of the file.
    if (dirs?.some((dir) => samePath(dir, folder) || samePath(dir, zenDir(folder)))) reload();
  });
  return () => {
    clearTimeout(timer);
    stop();
  };
}
