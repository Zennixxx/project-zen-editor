import { Service, type Branch, type Change, type FileVersion, type State } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/git';
import { isDesktop } from './runtime';

export type { Branch, Change, FileVersion, State };

export type Revision = 'HEAD' | 'INDEX';

/** What the UI shows before the first status arrives, and in a regular browser. */
export const EMPTY_STATE: State = { available: false, version: '', isRepo: false, root: '', branch: '', head: '', upstream: '', ahead: 0, behind: 0, syncing: '', changes: [] };

const DESKTOP_ONLY = 'Git is available in the desktop app only';

function desktop<T>(call: () => Promise<T>): Promise<T> {
  return isDesktop() ? call() : Promise.reject(new Error(DESKTOP_ONLY));
}

export const gitStatus = (): Promise<State> => (isDesktop() ? Service.Status() : Promise.resolve(EMPTY_STATE));
export const gitRefresh = (): Promise<State> => (isDesktop() ? Service.Refresh() : Promise.resolve(EMPTY_STATE));
export const gitStage = (paths: string[]): Promise<void> => desktop(() => Service.Stage(paths));
export const gitStageAll = (): Promise<void> => desktop(() => Service.StageAll());
export const gitUnstage = (paths: string[]): Promise<void> => desktop(() => Service.Unstage(paths));
export const gitUnstageAll = (): Promise<void> => desktop(() => Service.UnstageAll());
export const gitDiscard = (paths: string[]): Promise<void> => desktop(() => Service.Discard(paths));
export const gitCommit = (message: string, amend: boolean): Promise<void> => desktop(() => Service.Commit(message, amend));
export const gitLastCommitMessage = (): Promise<string> => desktop(() => Service.LastCommitMessage());
export const gitBranches = async (): Promise<Branch[]> => (await desktop(() => Service.Branches())) ?? [];
export const gitCheckout = (name: string): Promise<void> => desktop(() => Service.Checkout(name));
export const gitCreateBranch = (name: string, checkout: boolean): Promise<void> => desktop(() => Service.CreateBranch(name, checkout));
export const gitPush = (): Promise<void> => desktop(() => Service.Push());
export const gitPull = (): Promise<void> => desktop(() => Service.Pull());
export const gitFetch = (): Promise<void> => desktop(() => Service.Fetch());
export const gitInit = (): Promise<void> => desktop(() => Service.Init());
export const gitShow = (path: string, rev: Revision): Promise<FileVersion> => desktop(() => Service.Show(path, rev));
