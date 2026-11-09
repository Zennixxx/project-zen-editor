import { Workbench } from '../../shell/Workbench';
import { TerminalPanel } from '../../panels/TerminalPanel';

export function WorkbenchScreen() {
  return <Workbench />;
}

/** The workbench with a floating group: used to check islands, sashes, drop overlays and floating groups. */
export function DockSpike() {
  return (
    <Workbench
      floating={{ view: { id: 'floating-terminal', title: 'Terminal (floating)', node: <TerminalPanel />, actions: 'terminal' }, right: 400, bottom: 80, width: 460, height: 230 }}
    />
  );
}
