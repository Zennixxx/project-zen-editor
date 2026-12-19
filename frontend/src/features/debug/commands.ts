import { registerCommand, type Command } from '../../commands/registry';
import { activeCodeEditor, useActiveEditor } from '../editor/activeEditor';
import {
  clearConsole,
  openOrCreateLaunchJson,
  pauseDebugging,
  restartDebugging,
  startOrContinue,
  stepInto,
  stepOut,
  stepOver,
  stopDebugging,
  toggleBreakpoint,
} from './store';

const COMMANDS: Command[] = [
  { id: 'debug.start', category: 'Debug', title: 'Start / Continue Debugging', run: startOrContinue },
  { id: 'debug.stop', category: 'Debug', title: 'Stop Debugging', when: 'inDebugMode', run: stopDebugging },
  { id: 'debug.restart', category: 'Debug', title: 'Restart Debugging', when: 'inDebugMode', run: restartDebugging },
  { id: 'debug.pause', category: 'Debug', title: 'Pause', when: 'inDebugMode && !debugPaused', run: pauseDebugging },
  { id: 'debug.stepOver', category: 'Debug', title: 'Step Over', when: 'debugPaused', run: stepOver },
  { id: 'debug.stepInto', category: 'Debug', title: 'Step Into', when: 'debugPaused', run: stepInto },
  { id: 'debug.stepOut', category: 'Debug', title: 'Step Out', when: 'debugPaused', run: stepOut },
  {
    id: 'debug.toggleBreakpoint',
    category: 'Debug',
    title: 'Toggle Breakpoint',
    when: 'editorTextFocus',
    run: () => {
      const path = useActiveEditor.getState().path;
      const line = activeCodeEditor()?.getPosition()?.lineNumber;
      if (path && line) void toggleBreakpoint(path, line);
    },
  },
  { id: 'debug.openLaunchConfig', category: 'Debug', title: 'Open launch.json', run: openOrCreateLaunchJson },
  { id: 'debug.clearConsole', category: 'Debug', title: 'Clear Debug Console', run: clearConsole },
];

export function registerDebugCommands(): () => void {
  const disposers = COMMANDS.map(registerCommand);
  return () => disposers.forEach((dispose) => dispose());
}
