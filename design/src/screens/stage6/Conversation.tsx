import type { ScreenProps } from '../../app/screen';
import { CHAT } from '../../mock/chat';
import { AgentReply, ChatFrame, Composer, InlineCode, StreamingDots, ThoughtSummary, ToolCard, UserMessage } from '../../panels/chat/parts';
import { agentView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

export function Conversation({ state }: ScreenProps) {
  const streaming = state === 'streaming';
  return (
    <Workbench
      focus="chat"
      layout={{ agent: true }}
      agent={agentView(
        <ChatFrame composer={<Composer streaming={streaming} />}>
          <UserMessage>{CHAT.user}</UserMessage>
          <ThoughtSummary open={state === 'thought'}>
            The retry loop wraps only the save call. It catches ConnectionError, so I should check what the fake repository raises in the failing test.
          </ThoughtSummary>
          <div className="flex flex-col gap-1.5">
            {CHAT.toolCalls.map((call) => (
              <ToolCard key={call.name} {...call} />
            ))}
          </div>
          {streaming ? (
            <>
              <div>
                {CHAT.agentIntro}
                <InlineCode>{CHAT.agentCode}</InlineCode>
                , so any other exception propagates
                <span className="bg-editorCursor-foreground ml-0.5 inline-block h-[1em] w-[2px] align-text-bottom" />
              </div>
              <StreamingDots />
            </>
          ) : (
            <AgentReply />
          )}
        </ChatFrame>,
      )}
    />
  );
}
