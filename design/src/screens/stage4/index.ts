import type { ScreenDef } from '../../app/screen';
import { BranchPicker } from './BranchPicker';
import { DiffEditor } from './DiffEditor';
import { NoGit } from './NoGit';
import { QuickDiff } from './QuickDiff';
import { ScmScreen } from './ScmScreen';
import { StatusBarGit } from './StatusBarGit';

const group = 'Stage 4 — Source Control';

export const STAGE4: ScreenDef[] = [
  { id: 's4-1', group, title: 'S4.1 SCM view', component: ScmScreen, states: { commit: 'Commit', amend: 'Amend' } },
  { id: 's4-2', group, title: 'S4.2 Branch picker', component: BranchPicker, states: { list: 'Checkout', create: 'Create' } },
  { id: 's4-3', group, title: 'S4.3 Diff editor', component: DiffEditor, states: { side: 'Side by side', inline: 'Inline' } },
  { id: 's4-4', group, title: 'S4.4 Gutter quick diff', component: QuickDiff },
  { id: 's4-5', group, title: 'S4.5 Status bar git', component: StatusBarGit, states: { clean: 'Clean', ahead: 'Ahead/behind', syncing: 'Sync in progress' } },
  { id: 's4-6', group, title: 'S4.6 No git / not a repo', component: NoGit, states: { init: 'Not a repository', 'no-git': 'Git not installed' } },
];
