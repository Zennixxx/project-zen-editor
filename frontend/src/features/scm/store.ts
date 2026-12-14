import { createElement } from 'react';
import { create } from 'zustand';
import { EVENTS, onEvent } from '../../services/events';
import {
  EMPTY_STATE,
  gitCommit,
  gitDiscard,
  gitFetch,
  gitInit,
  gitLastCommitMessage,
  gitPull,
  gitPush,
  gitRefresh,
  gitStage,
  gitStageAll,
  gitStatus,
  gitUnstage,
  gitUnstageAll,
  type Change,
  type State,
} from '../../services/git';
import { notify } from '../../store/notifications';
import { showDialog } from '../../store/overlays';
import { baseName } from '../explorer/store';
import { buildDecorations, groupChanges, NO_DECORATIONS, type ChangeGroup, type Decorations, type Groups } from './model';

export type DiffMode = 'side' | 'inline';

interface ScmState {
  git: State;
  /** False until the first status arrived. */
  loaded: boolean;
  groups: Groups;
  decorations: Decorations;
  message: string;
  amend: boolean;
  /** Title of the operation in flight, so the view can disable its buttons. */
  busy: string | null;
  collapsed: ReadonlySet<ChangeGroup>;
  diffMode: DiffMode;
}

const EMPTY_GROUPS: Groups = { conflict: [], staged: [], unstaged: [], untracked: [] };

export const useScm = create<ScmState>(() => ({
  git: EMPTY_STATE,
  loaded: false,
  groups: EMPTY_GROUPS,
  decorations: NO_DECORATIONS,
  message: '',
  amend: false,
  busy: null,
  collapsed: new Set(),
  diffMode: 'side',
}));

/** Replaces the whole git state; the backend always sends it complete. */
export function applyGitState(git: State): void {
  const same = useScm.getState().git;
  const changesSame = same.root === git.root && sameChanges(same.changes, git.changes);
  useScm.setState((state) => ({
    git,
    loaded: true,
    // Grouping and decorations are derived from the change list only, so a branch or sync update keeps them.
    groups: changesSame ? state.groups : groupChanges(git.changes),
    decorations: changesSame ? state.decorations : buildDecorations(git.changes, git.root),
  }));
}

function sameChanges(a: State['changes'], b: State['changes']): boolean {
  const left = a ?? [];
  const right = b ?? [];
  return (
    left.length === right.length &&
    left.every((change, i) => change.path === right[i]?.path && change.group === right[i]?.group && change.status === right[i]?.status && change.origRel === right[i]?.origRel)
  );
}

export const isGitRepo = (git: State): boolean => git.available && git.isRepo;

export function reportError(title: string, error: unknown): void {
  notify('error', title, String(error).replace(/^Error: /, ''));
}

let started = false;

/** Loads the status once and follows `git:changed` for the life of the window. */
export function startScm(): void {
  if (started) return;
  started = true;
  let eventSeen = false;
  onEvent(EVENTS.gitChanged, (git) => {
    eventSeen = true;
    applyGitState(git);
  });
  gitStatus()
    .then((git) => {
      if (!eventSeen) applyGitState(git);
    })
    .catch((error: unknown) => {
      useScm.setState({ loaded: true });
      reportError('Could not read the git status', error);
    });
}

export async function refreshScm(): Promise<void> {
  try {
    applyGitState(await gitRefresh());
  } catch (error) {
    reportError('Could not refresh git', error);
  }
}

/** Runs one git operation, shows its stderr on failure and refreshes the state afterwards. */
async function perform(title: string, action: () => Promise<void>): Promise<boolean> {
  if (useScm.getState().busy) return false;
  useScm.setState({ busy: title });
  try {
    await action();
    return true;
  } catch (error) {
    reportError(`${title} failed`, error);
    return false;
  } finally {
    useScm.setState({ busy: null });
    await refreshScm();
  }
}

export const stageFiles = (paths: string[]): Promise<boolean> => perform('Stage', () => gitStage(paths));
export const unstageFiles = (paths: string[]): Promise<boolean> => perform('Unstage', () => gitUnstage(paths));
export const stageAll = (): Promise<boolean> => perform('Stage All', gitStageAll);
export const unstageAll = (): Promise<boolean> => perform('Unstage All', gitUnstageAll);
export const initRepository = (): Promise<boolean> => perform('Initialize Repository', gitInit);

export async function discardChanges(changes: readonly Change[]): Promise<boolean> {
  if (changes.length === 0) return false;
  const untracked = changes.filter((change) => change.group === 'untracked').length;
  const what = changes.length === 1 ? `the changes in '${baseName(changes[0]?.path ?? '')}'` : `the changes in ${changes.length} files`;
  const body = createElement(
    'div',
    null,
    createElement('p', null, `Discard ${what}? This cannot be undone.`),
    untracked > 0 &&
      createElement('p', { className: 'text-descriptionForeground mt-2 text-xs' }, `${untracked === 1 ? 'An untracked file is' : `${untracked} untracked files are`} moved to the Recycle Bin.`),
  );
  const confirmed = await showDialog('Discard Changes', body, [
    { label: 'Cancel', value: false },
    { label: 'Discard', value: true, variant: 'danger' },
  ]);
  if (!confirmed) return false;
  return perform('Discard', () => gitDiscard([...new Set(changes.map((change) => change.path))]));
}

export async function commitChanges(): Promise<boolean> {
  const { message, amend, groups } = useScm.getState();
  const text = message.trim();
  if (!text) {
    notify('warning', 'Enter a commit message');
    return false;
  }
  let stageEverything = false;
  if (groups.staged.length === 0 && !amend) {
    if (groups.unstaged.length + groups.untracked.length === 0) {
      notify('warning', 'Nothing to commit', 'There are no changes.');
      return false;
    }
    const choice = await showDialog('No staged changes', createElement('p', null, 'There are no staged changes to commit. Stage all changes and commit them?'), [
      { label: 'Cancel', value: false },
      { label: 'Stage All and Commit', value: true, variant: 'primary' },
    ]);
    if (!choice) return false;
    stageEverything = true;
  }
  const done = await perform(amend ? 'Amend' : 'Commit', async () => {
    if (stageEverything) await gitStageAll();
    await gitCommit(text, amend);
  });
  if (done) useScm.setState({ message: '', amend: false });
  return done;
}

export async function setAmend(amend: boolean): Promise<void> {
  useScm.setState({ amend });
  if (!amend || useScm.getState().message.trim()) return;
  try {
    const last = await gitLastCommitMessage();
    if (useScm.getState().amend && !useScm.getState().message.trim()) useScm.setState({ message: last });
  } catch (error) {
    reportError('Could not read the last commit', error);
  }
}

export const push = (): Promise<boolean> => perform('Push', gitPush);
export const pull = (): Promise<boolean> => perform('Pull', gitPull);
export const fetchRemote = (): Promise<boolean> => perform('Fetch', gitFetch);

/** Push when only ahead, pull when only behind, otherwise pull and then push. */
export async function sync(): Promise<void> {
  const { ahead, behind, upstream } = useScm.getState().git;
  if (!upstream) {
    await push();
    return;
  }
  if (behind > 0 && !(await pull())) return;
  if (ahead > 0) await push();
  else if (behind === 0) await fetchRemote();
}

export function toggleGroup(group: ChangeGroup): void {
  useScm.setState((state) => {
    const collapsed = new Set(state.collapsed);
    if (!collapsed.delete(group)) collapsed.add(group);
    return { collapsed };
  });
}
