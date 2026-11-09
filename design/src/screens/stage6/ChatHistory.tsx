import { Search } from 'lucide-react';
import { CHAT_HISTORY } from '../../mock/workspace';
import { SideView } from '../../panels/Section';
import { agentView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { Input, ListRow } from '../../ui';

export function ChatHistory() {
  return (
    <Workbench
      focus="chat"
      layout={{ agent: true }}
      agent={agentView(
        <SideView title="Chat history">
          <div className="shrink-0 px-3 pb-2">
            <Input placeholder="Search conversations" leading={<Search size={13} />} />
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-1">
            {CHAT_HISTORY.map((chat) => (
              <ListRow key={chat.title} selected={chat.active} className="rounded-md py-1.5" style={{ height: 'auto' }}>
                <div className="truncate">{chat.title}</div>
                <div className="text-descriptionForeground text-xs">
                  {chat.when} · {chat.turns} turns
                </div>
              </ListRow>
            ))}
          </div>
        </SideView>,
      )}
    />
  );
}
