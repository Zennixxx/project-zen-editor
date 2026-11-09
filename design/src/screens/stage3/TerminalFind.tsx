import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { FIND_LINES } from '../../mock/terminal';
import { SearchToggles } from '../../panels/SearchView';
import { terminalView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { IconButton, Input } from '../../ui';

function FindWidget() {
  return (
    <div className="bg-editorWidget-background border-editorWidget-border shadow-menu flex items-center gap-1 rounded-md border p-1">
      <Input defaultValue="error" className="w-52" trailing={<SearchToggles word={false} />} />
      <span className="text-descriptionForeground px-1 text-xs whitespace-nowrap">1 of 3</span>
      <IconButton label="Previous Match" size="sm">
        <ArrowUp size={14} />
      </IconButton>
      <IconButton label="Next Match" size="sm">
        <ArrowDown size={14} />
      </IconButton>
      <IconButton label="Close" size="sm">
        <X size={14} />
      </IconButton>
    </div>
  );
}

export function TerminalFind() {
  return <Workbench focus="terminal" panelHeight={260} panel={[terminalView({ lines: FIND_LINES, widget: <FindWidget /> })]} />;
}
