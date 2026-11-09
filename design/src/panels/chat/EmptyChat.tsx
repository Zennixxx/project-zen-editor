import { KeyRound, Sparkles } from 'lucide-react';
import { Button, Card, Input } from '../../ui';
import { ChatFrame, Composer } from './parts';

const SUGGESTIONS = ['Explain this project', 'Find the bug in the failing test', 'Write tests for service.py', 'Summarize my uncommitted changes'];

export function EmptyChat({ noKey }: { noKey?: boolean }) {
  return (
    <ChatFrame title="New chat" tokens="" composer={<Composer chips={noKey ? [] : ['service.py']} placeholder={noKey ? 'Add an API key to start' : 'Ask about your code…'} />}>
      {noKey ? (
        <Card className="mt-6 flex flex-col gap-2">
          <div className="flex items-center gap-2 font-medium">
            <KeyRound size={15} /> Connect Gemini
          </div>
          <p className="text-descriptionForeground text-xs">The key is stored in Windows Credential Manager and is only used from the backend.</p>
          <Input type="password" placeholder="Paste your API key" />
          <div className="flex items-center justify-between">
            <a className="text-textLink-foreground text-xs">Get a key in Google AI Studio</a>
            <Button variant="primary">Save key</Button>
          </div>
        </Card>
      ) : (
        <div className="mt-8 flex flex-col items-center gap-3">
          <Sparkles size={26} className="text-disabledForeground" />
          <div className="text-descriptionForeground text-center text-xs">Ask about this workspace or let the agent make changes. Edits always go through a diff review.</div>
          <div className="flex w-full flex-col gap-1">
            {SUGGESTIONS.map((text) => (
              <Button key={text} variant="ghost" className="justify-start font-normal">
                {text}
              </Button>
            ))}
          </div>
        </div>
      )}
    </ChatFrame>
  );
}
