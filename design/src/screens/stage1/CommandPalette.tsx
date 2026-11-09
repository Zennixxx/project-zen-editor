import type { ScreenProps } from '../../app/screen';
import { COMMANDS } from '../../mock/workspace';
import { QuickPick, type QuickPickItem } from '../../shell/QuickPick';
import { Workbench } from '../../shell/Workbench';

const toItem = (c: (typeof COMMANDS)[number], group?: string): QuickPickItem => ({
  label: c.prefix ? `${c.prefix}: ${c.label}` : c.label,
  shortcut: c.shortcut,
  group,
});

function items(state: string): QuickPickItem[] {
  if (state === 'empty') return [];
  if (state === 'commands') return COMMANDS.map((c) => toItem(c));
  const recent = COMMANDS.filter((c) => c.recent).map((c, i) => toItem(c, i === 0 ? 'Recently used' : undefined));
  const other = COMMANDS.filter((c) => !c.recent).map((c, i) => toItem(c, i === 0 ? 'Other commands' : undefined));
  return [...recent, ...other];
}

export function CommandPalette({ state }: ScreenProps) {
  return <Workbench overlay={<QuickPick value={state === 'empty' ? '>deploy to prod' : '>'} items={items(state)} empty="No matching commands" />} />;
}
