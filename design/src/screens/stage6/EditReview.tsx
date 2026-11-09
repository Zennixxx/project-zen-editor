import { Check, X } from 'lucide-react';
import { SERVICE_DIFF } from '../../mock/workspace';
import { ChatFrame, MONO, UserMessage } from '../../panels/chat/parts';
import { DiffView } from '../../panels/DiffView';
import { agentView } from '../../panels/views';
import { fileIconUrl } from '../../shell/icons/fileIcons';
import { Workbench } from '../../shell/Workbench';
import { Button, IconButton } from '../../ui';

function FileCard({ file, added, removed, lines, state }: { file: string; added: number; removed: number; lines: [string, string][]; state?: 'accepted' }) {
  return (
    <div className="border-editorWidget-border overflow-hidden rounded border text-xs">
      <div className="flex h-7 items-center gap-1.5 pr-1 pl-2">
        <img src={fileIconUrl(file)} alt="" className="size-4" />
        <span className="min-w-0 flex-1 truncate">{file}</span>
        <span className="text-gitDecoration-addedResourceForeground">+{added}</span>
        <span className="text-gitDecoration-deletedResourceForeground">−{removed}</span>
        {state === 'accepted' ? (
          <span className="text-success-foreground flex items-center gap-1 px-1">
            <Check size={13} /> Accepted
          </span>
        ) : (
          <>
            <IconButton label="Reject" size="sm" className="size-5">
              <X size={13} />
            </IconButton>
            <IconButton label="Accept" size="sm" className="text-success-foreground size-5">
              <Check size={13} />
            </IconButton>
          </>
        )}
      </div>
      {state !== 'accepted' && (
        <div className="border-editorWidget-border overflow-x-auto border-t py-1 whitespace-pre" style={MONO}>
          {lines.map(([sign, text], i) => (
            <div key={i} className={`px-2 ${sign === '+' ? 'bg-diffEditor-insertedLineBackground' : 'bg-diffEditor-removedLineBackground'}`}>
              {sign} {text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function EditReview() {
  return (
    <Workbench
      focus="chat"
      layout={{ agent: true }}
      panel={null}
      editors={[[{ id: 'review', title: 'service.py (Agent edit)', node: <DiffView rows={SERVICE_DIFF} lang="python" mode="side" />, actions: 'editor' }]]}
      agent={agentView(
        <ChatFrame
          footer={
            <div className="bg-editorWidget-background border-editorWidget-border flex items-center justify-between rounded-md border px-2 py-1.5 text-xs">
              <span>3 files changed</span>
              <span className="flex gap-1.5">
                <Button className="h-6">Reject all</Button>
                <Button variant="primary" className="h-6">
                  Accept all
                </Button>
              </span>
            </div>
          }
        >
          <UserMessage>Treat OSError as transient and count retries</UserMessage>
          <p>I updated the retry loop and added a counter. Review the changes before they are written:</p>
          <FileCard
            file="service.py"
            added={4}
            removed={2}
            lines={[
              ['-', 'except ConnectionError as exc:'],
              ['+', 'except (ConnectionError, OSError) as exc:'],
              ['+', 'metrics.retries.inc()'],
            ]}
          />
          <FileCard file="metrics.py" added={12} removed={0} lines={[['+', 'retries = Counter("order_retries_total")']]} />
          <FileCard file="test_service.py" added={8} removed={1} lines={[]} state="accepted" />
        </ChatFrame>,
      )}
    />
  );
}
