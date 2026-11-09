import { CodeView } from '../../app/CodeView';
import { useResolvedTheme } from '../../app/useTheme';
import { PYTHON_SAMPLE } from '../../mock/code';
import { RAMP_KEYS } from '../../theme/ramp';

function Titlebar() {
  return (
    <div className="bg-titleBar-activeBackground border-titleBar-border text-titleBar-activeForeground flex h-titlebar shrink-0 items-center border-b">
      <div className="w-12 text-center">≡</div>
      <div className="flex flex-1 justify-center">
        <div className="bg-input-background border-input-border text-descriptionForeground w-96 rounded-md border px-3 py-0.5 text-center text-xs">
          zen-editor
        </div>
      </div>
      <div className="flex h-full">
        {['—', '▢', '✕'].map((glyph) => (
          <div key={glyph} className="flex w-12 items-center justify-center">
            {glyph}
          </div>
        ))}
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: string }) {
  return (
    <div className="text-sideBarSectionHeader-foreground border-sideBarSectionHeader-border bg-sideBarSectionHeader-background border-b px-3 py-1.5 text-[11px] font-semibold tracking-wide uppercase">
      {children}
    </div>
  );
}

function Sidebar() {
  const theme = useResolvedTheme();
  const git = [
    ['M', 'text-gitDecoration-modifiedResourceForeground', 'service.py'],
    ['A', 'text-gitDecoration-addedResourceForeground', 'models.py'],
    ['U', 'text-gitDecoration-untrackedResourceForeground', 'notes.md'],
    ['D', 'text-gitDecoration-deletedResourceForeground', 'legacy.py'],
    ['C', 'text-gitDecoration-conflictingResourceForeground', 'merge.py'],
    ['', 'text-gitDecoration-ignoredResourceForeground', '.venv/'],
  ] as const;

  return (
    <aside className="bg-sideBar-background border-sideBar-border text-sideBar-foreground w-72 shrink-0 overflow-auto border-r">
      <SectionTitle>Neutral ramp</SectionTitle>
      <div className="grid grid-cols-4 gap-1.5 p-3">
        {RAMP_KEYS.map((key) => (
          <div key={key} className="truncate text-center text-[9px]" title={`${key} ${theme.ramp[key]}`}>
            <div className="border-editorWidget-border mb-0.5 h-6 rounded border" style={{ background: theme.ramp[key] }} />
            {key}
          </div>
        ))}
      </div>

      <SectionTitle>Controls</SectionTitle>
      <div className="flex flex-col gap-3 p-3">
        <div className="flex gap-2">
          <button className="bg-button-background text-button-foreground hover:bg-button-hoverBackground rounded px-3 py-1">Primary</button>
          <button className="bg-button-secondaryBackground text-button-secondaryForeground hover:bg-button-secondaryHoverBackground rounded px-3 py-1">
            Secondary
          </button>
          <span className="bg-badge-background text-badge-foreground self-center rounded-full px-2 text-[11px]">12</span>
        </div>
        <input
          placeholder="Search…"
          className="bg-input-background border-input-border text-input-foreground placeholder:text-input-placeholderForeground rounded border px-2 py-1"
        />
        <a className="text-textLink-foreground hover:text-textLink-activeForeground cursor-pointer">A link to documentation</a>
        <div className="bg-input-background h-1 overflow-hidden rounded">
          <div className="bg-progressBar-background h-full w-2/3" />
        </div>
      </div>

      <SectionTitle>List rows</SectionTitle>
      <div className="py-1">
        <div className="bg-list-activeSelectionBackground text-list-activeSelectionForeground flex h-row items-center px-3">Selected</div>
        <div className="bg-list-hoverBackground text-list-hoverForeground flex h-row items-center px-3">Hovered</div>
        <div className="bg-list-inactiveSelectionBackground text-foreground flex h-row items-center px-3">Inactive selection</div>
        {git.map(([badge, color, name]) => (
          <div key={name} className={`flex h-row items-center justify-between px-3 ${color}`}>
            {name}
            <span>{badge}</span>
          </div>
        ))}
      </div>

      <SectionTitle>Semantic</SectionTitle>
      <div className="flex gap-3 p-3 text-xs">
        <span className="text-editorError-foreground">Error</span>
        <span className="text-editorWarning-foreground">Warning</span>
        <span className="text-editorInfo-foreground">Info</span>
        <span className="text-success-foreground">Success</span>
      </div>
    </aside>
  );
}

function Editor() {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="bg-editorGroupHeader-tabsBackground border-tab-border flex h-tab shrink-0 border-b">
        <div className="bg-tab-activeBackground text-tab-activeForeground border-t-tab-activeBorderTop border-tab-border flex items-center border-x border-t-2 px-4">
          service.py
        </div>
        <div className="bg-tab-inactiveBackground text-tab-inactiveForeground flex items-center px-4">models.py</div>
      </div>
      <div className="min-h-0 flex-1">
        <CodeView code={PYTHON_SAMPLE} lang="python" activeLine={32} />
      </div>
    </div>
  );
}

export function ThemePlayground() {
  return (
    <div className="bg-canvas-background text-foreground flex h-full flex-col">
      <Titlebar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <Editor />
      </div>
      <div className="bg-statusBar-background border-statusBar-border text-statusBar-foreground flex h-statusbar shrink-0 items-center justify-between border-t px-3 text-xs">
        <span>main</span>
        <span>Ln 32, Col 1 · Spaces: 4 · UTF-8 · CRLF · Python</span>
      </div>
    </div>
  );
}
