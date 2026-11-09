import type { ScreenProps } from '../../app/screen';
import { DOTNET_BUILD_LINES, SHELL_LINES } from '../../mock/terminal';
import { outputView, problemsView, terminalView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

const BUILD = terminalView({ lines: DOTNET_BUILD_LINES }, { id: 't1', title: 'pwsh', tab: 'terminal' });
const CMD = terminalView({ lines: SHELL_LINES('D:\\work\\Orders.Api>', 'dir /b') }, { id: 't2', title: 'cmd', tab: 'terminal' });
const BASH = terminalView({ lines: SHELL_LINES('pavel@zen MINGW64 /d/work/Orders.Api (main) $ ') }, { id: 't3', title: 'Git Bash', tab: 'terminal' });

export function TerminalScreen({ state }: ScreenProps) {
  const output = state === 'output';
  return (
    <Workbench
      panelHeight={280}
      focus={output ? 'terminal' : 't1'}
      panel={
        output
          ? [terminalView({ lines: DOTNET_BUILD_LINES }), problemsView(), outputView()]
          : state === 'tabs'
            ? [BUILD, CMD, BASH, problemsView(), outputView()]
            : [BUILD]
      }
      panelSplit={state === 'split' ? [CMD] : undefined}
    />
  );
}
