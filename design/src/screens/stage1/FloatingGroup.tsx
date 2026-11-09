import { TerminalPanel } from '../../panels/TerminalPanel';
import { Workbench } from '../../shell/Workbench';

export function FloatingGroup() {
  return <Workbench floating={{ view: { id: 'floating-terminal', title: 'Terminal', node: <TerminalPanel />, actions: 'terminal' }, right: 400, bottom: 80, width: 480, height: 240 }} />;
}
