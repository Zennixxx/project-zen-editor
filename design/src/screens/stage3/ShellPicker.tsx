import { outputView, problemsView, terminalView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { MenuPanel } from '../../ui';

const PANEL_TOP_OFFSET = 24 + 8 + 210 - 35;

export function ShellPicker() {
  return (
    <Workbench
      focus="terminal"
      panel={[terminalView(), problemsView(), outputView()]}
      overlay={
        <div className="absolute w-64" style={{ right: 362, top: `calc(100% - ${PANEL_TOP_OFFSET}px)` }}>
          <MenuPanel
            entries={[
              { label: 'PowerShell 7', shortcut: 'Default', checked: true, highlighted: true },
              { label: 'Windows PowerShell' },
              { label: 'Command Prompt' },
              { label: 'Git Bash' },
              { type: 'separator' },
              { label: 'Split Terminal', shortcut: 'Ctrl+Shift+5' },
              { label: 'Select Default Profile…' },
            ]}
          />
        </div>
      }
    />
  );
}
