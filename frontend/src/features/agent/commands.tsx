import { registerCommand, type Command } from '../../commands/registry';
import { setContext } from '../../commands/context';
import { notify } from '../../store/notifications';
import { showDialog } from '../../store/overlays';
import { getDock } from '../../workbench/dockInstance';
import { focusComposer, newChat, removeKey, reportAgentError, startAgent, stopChat, useAgent } from './store';

async function showAgent(): Promise<void> {
  await getDock()?.reveal('agent');
}

const COMMANDS: Command[] = [
  {
    id: 'agent.newChat',
    category: 'Agent',
    title: 'New Chat',
    run: async () => {
      newChat();
      await showAgent();
      focusComposer();
    },
  },
  {
    id: 'agent.focus',
    category: 'Agent',
    title: 'Focus Chat',
    run: async () => {
      await showAgent();
      focusComposer();
    },
  },
  { id: 'agent.stop', category: 'Agent', title: 'Stop', when: 'agentRunning', run: stopChat },
  {
    id: 'agent.setApiKey',
    category: 'Agent',
    title: 'Set API Key',
    run: async () => {
      await showAgent();
      useAgent.setState({ editingKey: true, view: 'chat' });
    },
  },
  {
    id: 'agent.clearApiKey',
    category: 'Agent',
    title: 'Clear API Key',
    run: async () => {
      const choice = await showDialog('Clear the Gemini API key?', <p className="text-descriptionForeground text-xs">The key is removed from the system keyring.</p>, [
        { label: 'Cancel', value: false },
        { label: 'Clear', value: true, variant: 'danger' },
      ]);
      if (!choice) return;
      try {
        await removeKey();
        notify('info', 'API key cleared');
      } catch (error) {
        reportAgentError('Could not clear the API key', error);
      }
    },
  },
];

export function registerAgentCommands(): () => void {
  startAgent();
  const follow = useAgent.subscribe((state, previous) => {
    const running = (id: string | null, convs: typeof state.convs) => (id ? (convs[id]?.conv.running ?? false) : false);
    const now = running(state.currentId, state.convs);
    if (now !== running(previous.currentId, previous.convs)) setContext('agentRunning', now);
  });
  const disposers = COMMANDS.map(registerCommand);
  return () => {
    follow();
    disposers.forEach((dispose) => dispose());
  };
}
