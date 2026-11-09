import { CircleAlert, Download, TriangleAlert, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { checkContrast } from '../theme/contrast';
import { exportThemeJson } from '../theme/resolver';
import type { SettingsScope } from '../theme/settings';
import { Badge, Button, IconButton, Segmented, Textarea } from '../ui';
import { useDesign, useThemeSettings } from './store';
import { useResolvedTheme } from './useTheme';

function downloadThemeJson(json: string): void {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'zen-dark.resolved.json';
  link.click();
  URL.revokeObjectURL(url);
}

/** Live `settings.json` editor: every keystroke is parsed and applied to all screens. */
export function SettingsDrawer() {
  const open = useDesign((s) => s.settingsDrawerOpen);
  const set = useDesign((s) => s.set);
  const texts = useDesign((s) => s.settings);
  const setSettingsText = useDesign((s) => s.setSettingsText);
  const { diagnostics } = useThemeSettings();
  const theme = useResolvedTheme();
  const [scope, setScope] = useState<SettingsScope>('user');
  const issues = useMemo(() => checkContrast(theme), [theme]);

  if (!open) return null;

  const hasSyntaxError = diagnostics.some((d) => d.scope === scope && d.line !== undefined);

  return (
    <aside className="bg-menu-background text-menu-foreground border-menu-border shadow-float fixed top-0 bottom-0 left-0 z-40 flex w-[480px] max-w-full flex-col border-r text-xs">
      <header className="flex h-10 shrink-0 items-center gap-2 px-3">
        <span className="font-semibold">settings.json</span>
        <Segmented
          value={scope}
          onChange={setScope}
          options={[
            { value: 'user', label: 'User' },
            { value: 'workspace', label: 'Workspace' },
          ]}
        />
        <div className="flex-1" />
        <Button onClick={() => downloadThemeJson(exportThemeJson(theme))} title="Download the resolved token map as JSON">
          <Download size={13} /> Export
        </Button>
        <IconButton label="Close" onClick={() => set({ settingsDrawerOpen: false })}>
          <X size={14} />
        </IconButton>
      </header>

      <Textarea
        aria-label={`${scope} settings.json`}
        aria-invalid={hasSyntaxError || undefined}
        spellCheck={false}
        value={texts[scope]}
        onChange={(event) => setSettingsText(scope, event.target.value)}
        className="min-h-0 flex-1 rounded-none border-x-0 whitespace-pre"
        style={{ fontFamily: 'var(--zen-font-code)', fontSize: 'var(--zen-font-size-code)', lineHeight: 'var(--zen-code-line-height)' }}
      />

      <section className="max-h-[38%] shrink-0 overflow-auto p-3" aria-label="Settings problems">
        <h3 className="mb-1.5 flex items-center gap-1.5 font-semibold">
          Problems <Badge tone={diagnostics.length ? 'error' : 'neutral'}>{diagnostics.length}</Badge>
        </h3>
        {diagnostics.length === 0 && <p className="text-descriptionForeground mb-2">All values are valid.</p>}
        <ul className="mb-3 flex flex-col gap-1">
          {diagnostics.map((d, i) => (
            <li key={i} className="flex items-start gap-1.5">
              <CircleAlert size={13} className="text-editorError-foreground mt-0.5 shrink-0" />
              <span>
                <span className="text-descriptionForeground">
                  {d.scope}
                  {d.line !== undefined && `:${d.line}`}
                </span>{' '}
                {d.message}
              </span>
            </li>
          ))}
        </ul>

        <h3 className="mb-1.5 flex items-center gap-1.5 font-semibold">
          Contrast <Badge tone={issues.length ? 'warning' : 'neutral'}>{issues.length}</Badge>
        </h3>
        {issues.length === 0 && <p className="text-descriptionForeground">All checked pairs meet WCAG AA.</p>}
        <ul className="flex flex-col gap-1">
          {issues.map((issue) => (
            <li key={`${issue.fg}/${issue.bg}`} className="flex items-start gap-1.5">
              <TriangleAlert size={13} className="text-editorWarning-foreground mt-0.5 shrink-0" />
              <span className="border-editorWidget-border text-2xs mt-px shrink-0 rounded-sm border px-1 font-medium" style={{ color: issue.fgColor, background: issue.bgColor }}>
                Aa
              </span>
              <span className="min-w-0 break-words">
                {issue.ratio.toFixed(2)} of {issue.min}: {issue.fg} on {issue.bg}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
