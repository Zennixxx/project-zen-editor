import { ChatFrame, ToolCard, UserMessage } from '../../panels/chat/parts';
import { agentView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

const READ_RESULT = `31  async def process(self, order, ...):
32      # Retry transient storage errors
33      for attempt in range(1, MAX_RETRIES + 1):
34          try:`;

const GREP_RESULT = `src/orders/service.py:39:  except ConnectionError as exc:
src/orders/repository.py:22:  except OSError:`;

export function ToolCalls() {
  return (
    <Workbench
      focus="chat"
      layout={{ agent: true }}
      agent={agentView(
        <ChatFrame>
          <UserMessage>Check how errors are retried</UserMessage>
          <div className="flex flex-col gap-1.5">
            <ToolCard name="list_dir" arg="src/orders" result="4 entries" />
            <ToolCard name="read_file" arg="src/orders/service.py" result="48 lines">
              {READ_RESULT}
            </ToolCard>
            <ToolCard name="grep" arg={'"except" src/orders'} result="2 matches">
              {GREP_RESULT}
            </ToolCard>
            <ToolCard name="read_file" arg="src/orders/retry.py" error>
              ENOENT: no such file or directory
            </ToolCard>
            <ToolCard name="find_files" arg="**/retry*.py" running />
          </div>
        </ChatFrame>,
      )}
    />
  );
}
