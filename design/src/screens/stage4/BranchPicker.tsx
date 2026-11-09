import { Check, GitBranch, Plus, Cloud } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { BRANCHES } from '../../mock/workspace';
import { QuickPick, type QuickPickItem } from '../../shell/QuickPick';
import { Workbench } from '../../shell/Workbench';

const LIST: QuickPickItem[] = [
  { icon: <Plus size={14} />, label: 'Create new branch…' },
  { icon: <Plus size={14} />, label: 'Create new branch from…' },
  ...BRANCHES.local.map((b, i) => ({
    group: i === 0 ? 'Local branches' : undefined,
    icon: b.current ? <Check size={14} /> : <GitBranch size={14} />,
    label: b.name,
    detail: b.detail,
  })),
  ...BRANCHES.remote.map((b, i) => ({
    group: i === 0 ? 'Remote branches' : undefined,
    icon: <Cloud size={14} />,
    label: b.name,
    detail: b.detail,
  })),
];

const CREATE: QuickPickItem[] = [
  { icon: <Plus size={14} />, label: "Create branch 'feature/retry-budget'", description: 'from main' },
  { icon: <Plus size={14} />, label: "Create branch 'feature/retry-budget' from…" },
  { group: 'Similar branches', icon: <GitBranch size={14} />, label: 'feature/retry-metrics', detail: 'yesterday' },
];

export function BranchPicker({ state }: ScreenProps) {
  const create = state === 'create';
  return <Workbench overlay={<QuickPick value={create ? 'feature/retry-budget' : ''} placeholder="Select a branch to checkout" items={create ? CREATE : LIST} active={create ? 0 : 3} />} />;
}
