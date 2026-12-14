import { createElement } from 'react';
import { Check, Cloud, GitBranch, Plus, type LucideIcon } from 'lucide-react';
import { registerCommand, type Command } from '../../commands/registry';
import { gitBranches, gitCheckout, gitCreateBranch, type Branch } from '../../services/git';
import { notify } from '../../store/notifications';
import { openPicker, type PickerItem } from '../../store/overlays';
import { useWorkspace } from '../../store/workspace';
import { useActiveEditor } from '../editor/activeEditor';
import { openChangesOf } from './actions';
import { commitChanges, fetchRemote, initRepository, isGitRepo, pull, push, refreshScm, reportError, stageAll, startScm, unstageAll, useScm } from './store';

const icon = (Icon: LucideIcon) => createElement(Icon, { size: 14 });

/** Runs a branch operation; the state follows through `git:changed`. */
async function switchBranch(title: string, action: () => Promise<void>): Promise<void> {
  try {
    await action();
  } catch (error) {
    reportError(title, error);
  }
  await refreshScm();
}

const createItem =
  (from: string) =>
  (query: string): PickerItem | null =>
    query
      ? {
          label: `Create branch '${query}'`,
          description: from ? `from ${from}` : undefined,
          icon: icon(Plus),
          run: () => void switchBranch('Could not create the branch', () => gitCreateBranch(query, true)),
        }
      : null;

function branchItem(branch: Branch): PickerItem {
  return {
    label: branch.name,
    description: branch.subject,
    detail: branch.current ? 'Current' : branch.head,
    icon: icon(branch.current ? Check : branch.remote ? Cloud : GitBranch),
    group: branch.remote ? 'Remote branches' : 'Local branches',
    run: () => {
      if (!branch.current) void switchBranch(`Could not check out ${branch.name}`, () => gitCheckout(branch.name));
    },
  };
}

function ready(): boolean {
  const { git } = useScm.getState();
  if (isGitRepo(git)) return true;
  notify('warning', git.available ? 'Not a Git repository' : 'Git is not installed', git.available ? 'Initialize a repository first.' : undefined);
  return false;
}

export async function pickBranch(): Promise<void> {
  if (!ready()) return;
  try {
    const items = (await gitBranches()).map(branchItem);
    openPicker(
      'Select a branch to check out, or type a name to create one',
      items,
      Math.max(
        0,
        items.findIndex((item) => item.detail === 'Current'),
      ),
      {
        create: createItem(useScm.getState().git.branch),
      },
    );
  } catch (error) {
    reportError('Could not list branches', error);
  }
}

export function createBranchPicker(): void {
  if (!ready()) return;
  openPicker('New branch name (Enter to create)', [], 0, { create: createItem(useScm.getState().git.branch), empty: 'Type a name for the new branch' });
}

const needsRepo = (run: () => Promise<unknown> | void) => async (): Promise<void> => {
  if (ready()) await run();
};

const COMMANDS: Command[] = [
  { id: 'git.commit', category: 'Git', title: 'Commit', run: needsRepo(commitChanges) },
  { id: 'git.stageAll', category: 'Git', title: 'Stage All Changes', run: needsRepo(stageAll) },
  { id: 'git.unstageAll', category: 'Git', title: 'Unstage All Changes', run: needsRepo(unstageAll) },
  { id: 'git.push', category: 'Git', title: 'Push', run: needsRepo(push) },
  { id: 'git.pull', category: 'Git', title: 'Pull', run: needsRepo(pull) },
  { id: 'git.fetch', category: 'Git', title: 'Fetch', run: needsRepo(fetchRemote) },
  { id: 'git.checkout', category: 'Git', title: 'Checkout Branch…', run: pickBranch },
  { id: 'git.createBranch', category: 'Git', title: 'Create Branch…', run: createBranchPicker },
  {
    id: 'git.init',
    category: 'Git',
    title: 'Initialize Repository',
    run: async () => {
      if (useWorkspace.getState().folder) await initRepository();
      else notify('warning', 'No folder opened');
    },
  },
  { id: 'git.refresh', category: 'Git', title: 'Refresh', run: needsRepo(refreshScm) },
  { id: 'git.openChanges', category: 'Git', title: 'Open Changes', run: needsRepo(() => openChangesOf(useActiveEditor.getState().path)) },
];

export function registerScmCommands(): () => void {
  startScm();
  const disposers = COMMANDS.map(registerCommand);
  return () => disposers.forEach((dispose) => dispose());
}
