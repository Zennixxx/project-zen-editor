import { SquareTerminal } from 'lucide-react';
import { ChatFrame, MONO, UserMessage } from '../../panels/chat/parts';
import { agentView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { Button } from '../../ui';

export function CommandConfirm() {
  return (
    <Workbench
      focus="chat"
      layout={{ agent: true }}
      agent={agentView(
        <ChatFrame>
          <UserMessage>Run the tests after the change</UserMessage>
          <p>I need to run the test suite to confirm the fix.</p>
          <div className="border-focusBorder rounded-md border text-xs">
            <div className="text-descriptionForeground flex items-center gap-1.5 px-2.5 pt-2">
              <SquareTerminal size={13} /> <span className="font-medium">run_command</span> needs your approval
            </div>
            <pre className="bg-input-background mx-2.5 mt-2 overflow-auto rounded-sm px-2 py-1.5" style={MONO}>
              pytest -q tests/test_service.py
            </pre>
            <div className="text-descriptionForeground mx-2.5 mt-1.5 truncate" style={MONO}>
              cwd: D:\work\orders-service
            </div>
            <div className="flex gap-1.5 p-2.5">
              <Button variant="primary" className="h-6">
                Allow
              </Button>
              <Button className="h-6">Deny</Button>
              <Button variant="ghost" className="ml-auto h-6">
                Always allow pytest
              </Button>
            </div>
          </div>
        </ChatFrame>,
      )}
    />
  );
}
