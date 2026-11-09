import type { ScreenProps } from '../../app/screen';
import { CHAT } from '../../mock/chat';
import { Banner, ChatFrame, Composer, ThoughtSummary, UserMessage } from '../../panels/chat/parts';
import { agentView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { Button } from '../../ui';

export function ChatErrors({ state }: ScreenProps) {
  const retry = state === 'retry';
  return (
    <Workbench
      focus="chat"
      layout={{ agent: true }}
      agent={agentView(
        <ChatFrame composer={<Composer streaming={retry} />}>
          <UserMessage>{CHAT.user}</UserMessage>
          <ThoughtSummary />
          {retry ? (
            <Banner kind="error" title="429 Too Many Requests" actions={<Button className="h-6">Retry now</Button>}>
              Rate limit reached. Retrying in 12 s (attempt 2 of 5).
            </Banner>
          ) : (
            <Banner kind="warning" title="Thinking level not supported">
              gemini-2.5-flash rejected thinkingLevel. The request was resent with the model default.
            </Banner>
          )}
        </ChatFrame>,
      )}
    />
  );
}
