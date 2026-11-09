import { useResolvedTheme } from '../../app/useTheme';
import { TOKEN_IDS } from '../../theme/tokenIds';

export function TokenSwatches() {
  const theme = useResolvedTheme();
  const groups = Map.groupBy(TOKEN_IDS, (id) => id.split('.')[0] ?? id);

  return (
    <div className="bg-sideBar-background text-foreground h-full overflow-auto p-6">
      <h1 className="mb-1 text-lg font-semibold">Resolved tokens</h1>
      <p className="text-descriptionForeground mb-6 text-xs">
        {TOKEN_IDS.length} tokens · Graphite · accent {theme.accent}
      </p>
      <div className="grid grid-cols-3 gap-x-6 gap-y-5">
        {[...groups].map(([group, ids]) => (
          <section key={group}>
            <h2 className="text-descriptionForeground mb-1.5 text-[11px] font-medium tracking-wide uppercase">{group}</h2>
            {ids.map((id) => (
              <div key={id} className="flex h-row items-center gap-2 text-xs">
                <span className="border-editorWidget-border size-4 shrink-0 rounded border" style={{ background: theme.tokens[id] }} />
                <span className="min-w-0 flex-1 truncate">{id}</span>
                <span className="text-descriptionForeground font-mono text-[10px]">{theme.tokens[id]}</span>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
