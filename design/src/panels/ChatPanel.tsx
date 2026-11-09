import { CHAT } from '../mock/chat';
import { AgentReply, ChatFrame, ThoughtSummary, ToolCard, UserMessage } from './chat/parts';

export function ChatPanel() {
  return (
    <ChatFrame>
      <UserMessage>{CHAT.user}</UserMessage>
      <ThoughtSummary />
      <div className="flex flex-col gap-1.5">
        {CHAT.toolCalls.map((call) => (
          <ToolCard key={call.name} {...call} />
        ))}
      </div>
      <AgentReply />
    </ChatFrame>
  );
}
