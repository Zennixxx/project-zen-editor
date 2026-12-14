import { ArrowLeft, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Input, IconButton, ListRow } from '../../ui';
import { formatWhen } from './model';
import { newChat, openChat, removeChat, useAgent } from './store';

/** S6.9: past conversations of the workspace. */
export function History() {
  const conversations = useAgent((state) => state.conversations);
  const currentId = useAgent((state) => state.currentId);
  const [query, setQuery] = useState('');
  const shown = conversations.filter((item) => (item.title || 'New chat').toLowerCase().includes(query.toLowerCase()));

  return (
    <>
      <div className="text-descriptionForeground h-row flex shrink-0 items-center gap-1 px-2 text-xs">
        <IconButton label="Back to chat" size="sm" onClick={() => useAgent.setState({ view: 'chat' })}>
          <ArrowLeft size={14} />
        </IconButton>
        <span>Chat history</span>
      </div>
      <div className="shrink-0 px-3 pb-2">
        <Input placeholder="Search conversations" leading={<Search size={13} />} value={query} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-1" role="listbox">
        {shown.length === 0 && <div className="text-descriptionForeground px-3 py-2 text-xs">{conversations.length === 0 ? 'No conversations yet' : 'No matching conversations'}</div>}
        {shown.map((item) => (
          <ListRow
            key={item.id}
            selected={item.id === currentId}
            className="group/row rounded-md py-1.5"
            style={{ height: 'auto' }}
            onClick={() => void openChat(item.id)}
            trailing={
              <IconButton
                label="Delete conversation"
                size="sm"
                className="size-5 opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
                onClick={(event) => {
                  event.stopPropagation();
                  void removeChat(item.id);
                }}
              >
                <Trash2 size={13} />
              </IconButton>
            }
          >
            <div className="truncate">{item.title || 'New chat'}</div>
            <div className="text-descriptionForeground truncate text-xs">{[formatWhen(item.updated), item.model].filter(Boolean).join(' · ')}</div>
          </ListRow>
        ))}
      </div>
      <div className="shrink-0 p-2">
        <button type="button" className="text-textLink-foreground hover:text-textLink-activeForeground text-xs" onClick={newChat}>
          Start a new chat
        </button>
      </div>
    </>
  );
}
