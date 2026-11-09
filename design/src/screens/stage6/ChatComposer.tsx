import type { ScreenProps } from '../../app/screen';
import { CHAT } from '../../mock/chat';
import { ChatFrame, Composer, StreamingDots, ThoughtSummary, UserMessage } from '../../panels/chat/parts';
import { agentView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

export function ChatComposer({ state }: ScreenProps) {
  const streaming = state === 'streaming';
  return (
    <Workbench
      focus="chat"
      layout={{ agent: true }}
      agent={agentView(
        <ChatFrame
          tokens="12.4k / 1M tokens"
          composer={<Composer streaming={streaming} mode={state === 'ask' ? 'Ask' : 'Agent'} menu={state === 'model' || state === 'thinking' ? state : undefined} />}
        >
          <UserMessage>{CHAT.user}</UserMessage>
          {streaming && (
            <>
              <ThoughtSummary />
              <StreamingDots />
            </>
          )}
        </ChatFrame>,
      )}
    />
  );
}
