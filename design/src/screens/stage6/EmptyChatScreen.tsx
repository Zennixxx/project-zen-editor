import type { ScreenProps } from '../../app/screen';
import { EmptyChat } from '../../panels/chat/EmptyChat';
import { agentView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

export function EmptyChatScreen({ state }: ScreenProps) {
  return <Workbench focus="chat" layout={{ agent: true }} agent={agentView(<EmptyChat noKey={state === 'no-key'} />)} />;
}
