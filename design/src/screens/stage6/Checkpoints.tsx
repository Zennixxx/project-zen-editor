import { RotateCcw } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { AgentReply, ChatFrame, UserMessage } from '../../panels/chat/parts';
import { agentView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { Button } from '../../ui';

export function Checkpoints({ state }: ScreenProps) {
  return (
    <Workbench
      focus="chat"
      layout={{ agent: true }}
      agent={agentView(
        <ChatFrame>
          <UserMessage
            actions={
              <button type="button" className="text-textLink-foreground hover:text-textLink-activeForeground flex items-center gap-1 text-xs">
                <RotateCcw size={12} /> Revert to this point
              </button>
            }
          >
            Treat OSError as transient
          </UserMessage>
          {state === 'confirm' && (
            <div className="bg-editorWidget-background border-editorWarning-foreground rounded-md border p-2.5 text-xs">
              <div className="font-medium">Revert to this point?</div>
              <p className="text-descriptionForeground mt-1">Restores 3 files changed after this message and removes the 2 later turns.</p>
              <div className="mt-2 flex justify-end gap-1.5">
                <Button className="h-6">Cancel</Button>
                <Button variant="danger" className="h-6">
                  Revert
                </Button>
              </div>
            </div>
          )}
          <AgentReply />
          <UserMessage>Also add a metric for retries</UserMessage>
          <p>Added a counter in metrics.py and incremented it in the retry branch.</p>
        </ChatFrame>,
      )}
    />
  );
}
