import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { State } from '../../services/git';

const git = vi.hoisted(() => ({
  gitCommit: vi.fn(() => Promise.resolve()),
  gitStageAll: vi.fn(() => Promise.resolve()),
  gitRefresh: vi.fn(),
  gitLastCommitMessage: vi.fn(() => Promise.resolve('previous subject')),
  gitStage: vi.fn(() => Promise.resolve()),
}));

vi.mock('../../services/git', () => ({
  EMPTY_STATE: { available: false, version: '', isRepo: false, root: '', branch: '', head: '', upstream: '', ahead: 0, behind: 0, syncing: '', changes: [] },
  gitStatus: vi.fn(),
  gitDiscard: vi.fn(),
  gitFetch: vi.fn(),
  gitInit: vi.fn(),
  gitPull: vi.fn(),
  gitPush: vi.fn(),
  gitUnstage: vi.fn(),
  gitUnstageAll: vi.fn(),
  ...git,
}));
vi.mock('../../services/events', () => ({ EVENTS: { gitChanged: 'git:changed' }, onEvent: vi.fn(() => () => undefined) }));

import { notify } from '../../store/notifications';
import { applyGitState, commitChanges, setAmend, stageFiles, toggleGroup, useScm } from './store';

vi.mock('../../store/notifications', () => ({ notify: vi.fn() }));
vi.mock('../../store/overlays', () => ({ showDialog: vi.fn(() => Promise.resolve(true)) }));

const state = (overrides: Partial<State> = {}): State => ({
  available: true,
  version: '2.47',
  isRepo: true,
  root: 'C:\\w',
  branch: 'main',
  head: 'abc1234',
  upstream: 'origin/main',
  ahead: 0,
  behind: 0,
  syncing: '',
  changes: [],
  ...overrides,
});

const change = (rel: string, group: string, status: string) => ({ path: `C:\\w\\${rel}`, rel, origRel: '', group, status });

beforeEach(() => {
  vi.clearAllMocks();
  useScm.setState({ message: '', amend: false, busy: null, collapsed: new Set() });
  applyGitState(state());
  git.gitRefresh.mockResolvedValue(state());
});

describe('applyGitState', () => {
  it('groups changes and derives decorations', () => {
    applyGitState(state({ changes: [change('a.ts', 'staged', 'M'), change('Файл.txt', 'untracked', '?')] }));
    const { groups, decorations, loaded } = useScm.getState();
    expect(loaded).toBe(true);
    expect(groups.staged.map((c) => c.rel)).toEqual(['a.ts']);
    expect(groups.untracked.map((c) => c.rel)).toEqual(['Файл.txt']);
    expect(decorations.files.get('C:\\w\\Файл.txt')).toBe('U');
  });

  it('keeps the derived data when only the branch state changes', () => {
    applyGitState(state({ changes: [change('a.ts', 'unstaged', 'M')] }));
    const before = useScm.getState();
    applyGitState(state({ changes: [change('a.ts', 'unstaged', 'M')], ahead: 2, syncing: 'push' }));
    const after = useScm.getState();
    expect(after.groups).toBe(before.groups);
    expect(after.decorations).toBe(before.decorations);
    expect(after.git.ahead).toBe(2);
  });

  it('accepts a null change list', () => {
    applyGitState(state({ changes: null }));
    expect(useScm.getState().groups.unstaged).toEqual([]);
  });
});

describe('commitChanges', () => {
  it('refuses an empty message', async () => {
    expect(await commitChanges()).toBe(false);
    expect(notify).toHaveBeenCalledWith('warning', 'Enter a commit message');
    expect(git.gitCommit).not.toHaveBeenCalled();
  });

  it('commits staged changes and clears the box', async () => {
    applyGitState(state({ changes: [change('a.ts', 'staged', 'M')] }));
    useScm.setState({ message: ' Fix the thing ' });
    expect(await commitChanges()).toBe(true);
    expect(git.gitCommit).toHaveBeenCalledWith('Fix the thing', false);
    expect(useScm.getState().message).toBe('');
    expect(useScm.getState().busy).toBeNull();
  });

  it('stages everything first after confirmation when nothing is staged', async () => {
    applyGitState(state({ changes: [change('a.ts', 'unstaged', 'M')] }));
    useScm.setState({ message: 'msg' });
    expect(await commitChanges()).toBe(true);
    expect(git.gitStageAll).toHaveBeenCalled();
    expect(git.gitCommit).toHaveBeenCalledWith('msg', false);
  });

  it('keeps the message when git fails', async () => {
    applyGitState(state({ changes: [change('a.ts', 'staged', 'M')] }));
    git.gitCommit.mockRejectedValueOnce(new Error('hook failed'));
    useScm.setState({ message: 'msg' });
    expect(await commitChanges()).toBe(false);
    expect(useScm.getState().message).toBe('msg');
    expect(notify).toHaveBeenCalledWith('error', 'Commit failed', 'hook failed');
  });
});

describe('setAmend', () => {
  it('prefills an empty box with the last message', async () => {
    await setAmend(true);
    expect(useScm.getState().message).toBe('previous subject');
  });

  it('does not overwrite typed text', async () => {
    useScm.setState({ message: 'mine' });
    await setAmend(true);
    expect(useScm.getState().message).toBe('mine');
  });
});

describe('operations', () => {
  it('refreshes the state after an operation', async () => {
    git.gitRefresh.mockResolvedValueOnce(state({ changes: [change('a.ts', 'staged', 'M')] }));
    await stageFiles(['C:\\w\\a.ts']);
    expect(git.gitStage).toHaveBeenCalledWith(['C:\\w\\a.ts']);
    expect(useScm.getState().groups.staged).toHaveLength(1);
  });

  it('toggles group collapsing', () => {
    toggleGroup('staged');
    expect(useScm.getState().collapsed.has('staged')).toBe(true);
    toggleGroup('staged');
    expect(useScm.getState().collapsed.has('staged')).toBe(false);
  });
});
