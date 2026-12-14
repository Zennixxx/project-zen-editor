import { EVENTS, onEvent } from '../../services/events';
import { useDocs } from '../editor/documents';
import { isGitRepo, refreshScm, useScm } from './store';

const REFRESH_DELAY_MS = 500;

/** The backend watches .git and expanded folders only, so saves and other file changes ask for a fresh status. */
export function followWorkingTree(): () => void {
  let timer: number | undefined;
  const schedule = () => {
    if (!isGitRepo(useScm.getState().git)) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void refreshScm(), REFRESH_DELAY_MS);
  };
  const stopDocs = useDocs.subscribe((state, previous) => {
    if (Object.values(state.docs).some((doc) => previous.docs[doc.path]?.dirty && !doc.dirty)) schedule();
  });
  const stopFiles = onEvent(EVENTS.filesChanged, schedule);
  return () => {
    stopDocs();
    stopFiles();
    window.clearTimeout(timer);
  };
}
