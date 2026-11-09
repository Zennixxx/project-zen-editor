import { ChevronRight, ChevronsDownUp, RefreshCw, Replace, X } from 'lucide-react';
import { SEARCH_RESULTS } from '../mock/workspace';
import { fileIconUrl } from '../shell/icons/fileIcons';
import { Badge, IconButton, Input, ListRow } from '../ui';
import { SideView } from './Section';

function Toggle({ label, text, pressed }: { label: string; text: string; pressed?: boolean }) {
  return (
    <IconButton label={label} pressed={pressed} size="sm" className="size-5 font-mono text-[10px]">
      {text}
    </IconButton>
  );
}

export function SearchToggles({ regex, word = true }: { regex?: boolean; word?: boolean }) {
  return (
    <>
      <Toggle label="Match Case" text="Aa" />
      <Toggle label="Match Whole Word" text="ab" pressed={word} />
      <Toggle label="Use Regular Expression" text=".*" pressed={regex} />
    </>
  );
}

export function SearchView({ replace }: { replace?: boolean }) {
  return (
    <SideView
      actions={
        <>
          <RefreshCw size={13} />
          <ChevronsDownUp size={14} />
          <X size={14} />
        </>
      }
    >
      <div className="flex shrink-0 flex-col gap-1.5 px-3 pt-1 pb-2">
        <Input defaultValue="MAX_RETRIES" trailing={<SearchToggles />} />
        {replace && <Input defaultValue="RETRY_LIMIT" placeholder="Replace" trailing={<IconButton label="Replace All" size="sm" className="size-5"><Replace size={12} /></IconButton>} />}
        <Input placeholder="files to include" className="opacity-80" />
        <div className="text-descriptionForeground text-xs">5 results in 3 files</div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto pb-1">
        {SEARCH_RESULTS.map((group) => (
          <div key={group.file}>
            <ListRow
              leading={
                <>
                  <ChevronRight size={14} className="text-descriptionForeground rotate-90" />
                  <img src={fileIconUrl(group.file)} alt="" className="size-4" />
                </>
              }
              trailing={<Badge tone="neutral">{group.matches.length}</Badge>}
            >
              {group.file} <span className="text-descriptionForeground ml-1 text-xs">{group.dir}</span>
            </ListRow>
            {group.matches.map((m, i) => (
              <ListRow key={m.line} indent={28} selected={group.file === 'service.py' && i === 1} inactive className="text-xs">
                <span className="font-mono whitespace-pre">
                  <span className="text-descriptionForeground">{m.before.slice(-12)}</span>
                  {replace ? (
                    <>
                      <span className="bg-diffEditor-removedTextBackground line-through">{m.match}</span>
                      <span className="bg-diffEditor-insertedTextBackground">RETRY_LIMIT</span>
                    </>
                  ) : (
                    <span className="bg-editor-findMatchHighlightBackground">{m.match}</span>
                  )}
                  <span className="text-descriptionForeground">{m.after}</span>
                </span>
              </ListRow>
            ))}
          </div>
        ))}
      </div>
    </SideView>
  );
}
