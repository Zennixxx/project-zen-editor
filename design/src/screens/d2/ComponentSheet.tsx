import { AtSign, Copy, FileText, Folder, Plus, RefreshCw, Search, Settings, Trash2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Chip,
  ContextMenu,
  Dialog,
  DropdownMenu,
  EmptyState,
  IconButton,
  InlineRenameInput,
  Input,
  Kbd,
  ListRow,
  MenuPanel,
  ProgressBar,
  Radio,
  Segmented,
  Select,
  Spinner,
  Splitter,
  Tabs,
  Textarea,
  Toast,
  ToastStack,
  Toggle,
  Tooltip,
  TreeRow,
  type ButtonVariant,
  type MenuEntry,
  type SelectOption,
} from '../../ui';
import { fileIconUrl, folderIconUrl } from '../../shell/icons/fileIcons';
import { RADIUS, SHADOWS } from '../../theme/scale';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-panel-border border-b py-6">
      <h2 className="text-descriptionForeground mb-4 text-xs font-semibold tracking-wide uppercase">{title}</h2>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-4">
      <div className="text-descriptionForeground w-28 shrink-0 pt-1 text-xs">{label}</div>
      <div className="flex flex-1 flex-wrap items-start gap-3">{children}</div>
    </div>
  );
}

const STATES = [
  { label: 'default', props: {} },
  { label: 'hover', props: { 'data-force': 'hover' } },
  { label: 'active', props: { 'data-force': 'active' } },
  { label: 'focused', props: { 'data-force': 'focus' } },
  { label: 'disabled', props: { disabled: true } },
] as const;

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      {children}
      <span className="text-disabledForeground text-2xs">{label}</span>
    </div>
  );
}

const SELECT_OPTIONS: SelectOption[] = [
  { value: 'pwsh', label: 'PowerShell 7', hint: 'default' },
  { value: 'ps', label: 'Windows PowerShell' },
  { value: 'cmd', label: 'Command Prompt' },
  { value: 'bash', label: 'Git Bash', disabled: true },
];

const MENU: MenuEntry[] = [
  { label: 'Open Folder…', shortcut: 'Ctrl+K Ctrl+O' },
  { label: 'Recent', submenu: [{ label: 'orders-service' }, { label: 'zen-editor' }], submenuOpen: true, highlighted: true },
  { type: 'separator' },
  { label: 'Word Wrap', checked: true, shortcut: 'Alt+Z' },
  { label: 'Minimap' },
  { label: 'Save All', disabled: true },
  { type: 'separator' },
  { label: 'Delete', icon: <Trash2 size={13} />, danger: true },
];

const CONTEXT: MenuEntry[] = [
  { label: 'Rename', shortcut: 'F2' },
  { label: 'Copy Path', icon: <Copy size={13} />, shortcut: 'Ctrl+Alt+C' },
  { type: 'separator' },
  { label: 'Delete', icon: <Trash2 size={13} />, danger: true },
];

export function ComponentSheet() {
  const [dialog, setDialog] = useState(false);

  return (
    <div className="bg-editor-background h-full overflow-auto px-8 pb-10">
      <h1 className="pt-6 text-xl font-semibold">Component sheet</h1>
      <p className="text-descriptionForeground mt-1 text-xs">
        Every primitive in <code className="font-mono">src/ui</code>. States are forced with <code className="font-mono">data-force</code>; hover and
        right-click also work.
      </p>

      <Section title="Foundations">
        <Row label="Type scale">
          <div className="flex flex-col gap-1">
            {(
              [
                ['text-2xs', '11 — captions, key hints'],
                ['text-xs', '12 — secondary text, labels'],
                ['text-sm', '13 — body (default UI size)'],
                ['text-base', '14 — emphasized body'],
                ['text-lg', '16 — section titles'],
                ['text-xl', '20 — screen titles'],
              ] as const
            ).map(([cls, text]) => (
              <span key={cls} className={cls}>
                {text}
              </span>
            ))}
            <span className="text-sm">
              Weights: <span className="font-normal">400</span> · <span className="font-medium">500</span> · <span className="font-semibold">600</span>
            </span>
            <span className="font-mono text-sm">Monospace: src/orders/service.py != → =&gt;</span>
          </div>
        </Row>
        <Row label="Radius">
          {Object.entries(RADIUS).map(([name, px]) => (
            <Labeled key={name} label={`${name} · ${px}px`}>
              <div className="border-editorWidget-border bg-editorWidget-background size-14 border" style={{ borderRadius: `var(--zen-radius-${name})` }} />
            </Labeled>
          ))}
        </Row>
        <Row label="Elevation">
          {Object.keys(SHADOWS).map((name) => (
            <Labeled key={name} label={name}>
              <div className="bg-menu-background size-16 rounded-lg" style={{ boxShadow: `var(--zen-shadow-${name})` }} />
            </Labeled>
          ))}
        </Row>
        <Row label="Motion">
          <span className="text-descriptionForeground text-xs">fast 100 ms · normal 160 ms · cubic-bezier(0.2, 0, 0, 1) · disabled by prefers-reduced-motion</span>
        </Row>
      </Section>

      <Section title="Button">
        {(['primary', 'secondary', 'ghost', 'danger'] as ButtonVariant[]).map((variant) => (
          <Row key={variant} label={variant}>
            {STATES.map((s) => (
              <Labeled key={s.label} label={s.label}>
                <Button variant={variant} {...s.props}>
                  {variant === 'danger' ? 'Delete' : 'Commit'}
                </Button>
              </Labeled>
            ))}
          </Row>
        ))}
        <Row label="IconButton">
          {STATES.map((s) => (
            <Labeled key={s.label} label={s.label}>
              <IconButton label="Refresh" {...s.props}>
                <RefreshCw size={14} />
              </IconButton>
            </Labeled>
          ))}
          <Labeled label="pressed">
            <IconButton label="Match case" pressed>
              <span className="font-mono text-xs">Aa</span>
            </IconButton>
          </Labeled>
        </Row>
      </Section>

      <Section title="Input · Textarea · Rename">
        <Row label="Input">
          <Labeled label="default">
            <Input placeholder="Search" className="w-52" />
          </Labeled>
          <Labeled label="hover">
            <Input placeholder="Search" className="w-52" data-force="hover" />
          </Labeled>
          <Labeled label="focused">
            <Input defaultValue="orders" className="w-52" autoFocus={false} data-force="focus" />
          </Labeled>
          <Labeled label="error">
            <Input defaultValue="a/b?" aria-invalid className="w-52" />
          </Labeled>
          <Labeled label="disabled">
            <Input placeholder="Search" disabled className="w-52" />
          </Labeled>
        </Row>
        <Row label="With controls">
          <Input
            leading={<Search size={13} />}
            trailing={
              <>
                <IconButton label="Match case" size="sm" pressed>
                  <span className="font-mono text-2xs">Aa</span>
                </IconButton>
                <IconButton label="Whole word" size="sm">
                  <span className="font-mono text-2xs">ab</span>
                </IconButton>
                <IconButton label="Regex" size="sm">
                  <span className="font-mono text-2xs">.*</span>
                </IconButton>
              </>
            }
            placeholder="Search in files"
            className="w-72"
          />
        </Row>
        <Row label="Textarea">
          <Textarea placeholder="Message (Ctrl+Enter to commit)" className="w-72" />
          <Textarea defaultValue="Too long subject line…" aria-invalid className="w-72" />
        </Row>
        <Row label="Inline rename">
          <div className="border-editorWidget-border bg-sideBar-background w-60 rounded-md border py-1">
            <TreeRow depth={0} icon={<img src={fileIconUrl('service.py')} alt="" className="size-4" />}>
              <InlineRenameInput defaultValue="service.py" />
            </TreeRow>
            <TreeRow depth={0} icon={<img src={fileIconUrl('models.py')} alt="" className="size-4" />}>
              <InlineRenameInput defaultValue="models.py" error />
            </TreeRow>
          </div>
        </Row>
      </Section>

      <Section title="Select">
        <Row label="Closed">
          <Labeled label="default">
            <Select options={SELECT_OPTIONS} value="pwsh" className="w-52" />
          </Labeled>
          <Labeled label="hover">
            <Select options={SELECT_OPTIONS} value="pwsh" className="w-52" data-force="hover" />
          </Labeled>
          <Labeled label="focused">
            <Select options={SELECT_OPTIONS} value="pwsh" className="w-52" data-force="focus" />
          </Labeled>
          <Labeled label="error">
            <Select options={SELECT_OPTIONS} value="pwsh" invalid className="w-52" />
          </Labeled>
          <Labeled label="disabled">
            <Select options={SELECT_OPTIONS} value="pwsh" disabled className="w-52" />
          </Labeled>
        </Row>
        <Row label="Open">
          <div className="h-36">
            <Select options={SELECT_OPTIONS} value="ps" defaultOpen className="w-60" />
          </div>
        </Row>
      </Section>

      <Section title="Checkbox · Radio · Toggle · Segmented">
        <Row label="Checkbox">
          <Checkbox label="Unchecked" />
          <Checkbox label="Checked" defaultChecked />
          <Checkbox label="Mixed" indeterminate />
          <Checkbox label="Hover" data-force="hover" />
          <Checkbox label="Focused" data-force="focus" />
          <Checkbox label="Disabled" disabled />
          <Checkbox label="Disabled on" disabled defaultChecked />
        </Row>
        <Row label="Radio">
          <Radio name="r" label="Off" />
          <Radio name="r" label="On" defaultChecked />
          <Radio name="r2" label="Disabled" disabled />
        </Row>
        <Row label="Toggle">
          <Toggle label="Off" />
          <Toggle label="On" defaultChecked />
          <Toggle label="Disabled" disabled />
          <Toggle label="With description" description="Wrap long lines in the editor" defaultChecked />
        </Row>
        <Row label="Segmented">
          <Segmented
            value="agent"
            options={[
              { value: 'ask', label: 'Ask' },
              { value: 'agent', label: 'Agent' },
            ]}
          />
          <Segmented
            value="a"
            options={[
              { value: 'a', label: 'Unified' },
              { value: 'b', label: 'Split' },
              { value: 'c', label: 'Disabled', disabled: true },
            ]}
          />
        </Row>
      </Section>

      <Section title="Tabs · Badge · Kbd · Chip · Tooltip">
        <Row label="Tabs">
          <Tabs
            value="problems"
            tabs={[
              { id: 'terminal', label: 'Terminal' },
              { id: 'problems', label: 'Problems', count: 3 },
              { id: 'output', label: 'Output' },
            ]}
          />
        </Row>
        <Row label="Badge">
          <Badge>3</Badge>
          <Badge tone="neutral">12</Badge>
          <Badge tone="error">1</Badge>
          <Badge tone="warning">2</Badge>
          <Badge tone="success">OK</Badge>
        </Row>
        <Row label="Kbd">
          <Kbd>Ctrl</Kbd>
          <Kbd>Shift</Kbd>
          <Kbd>P</Kbd>
        </Row>
        <Row label="Chip">
          <Chip icon={<AtSign size={11} />} onRemove={() => undefined}>
            service.py
          </Chip>
          <Chip icon={<FileText size={11} />}>Selection · 14 lines</Chip>
          <Chip icon={<X size={11} />} onRemove={() => undefined}>
            Problems (3)
          </Chip>
        </Row>
        <Row label="Tooltip">
          <div className="pb-8">
            <Tooltip content="Toggle Sidebar" shortcut="Ctrl+B" open>
              <IconButton label="Toggle Sidebar">
                <Settings size={14} />
              </IconButton>
            </Tooltip>
          </div>
          <Tooltip content="Hover me" side="top">
            <Button>Hover</Button>
          </Tooltip>
        </Row>
      </Section>

      <Section title="TreeRow · ListRow">
        <Row label="Tree">
          <div className="border-editorWidget-border bg-sideBar-background w-64 rounded-md border py-1" role="listbox">
            <TreeRow depth={0} expanded icon={<img src={folderIconUrl('src', true)} alt="" className="size-4" />}>
              src
            </TreeRow>
            <TreeRow depth={1} selected icon={<img src={fileIconUrl('service.py')} alt="" className="size-4" />} trailing={<span className="text-gitDecoration-modifiedResourceForeground text-xs">M</span>}>
              service.py (selected)
            </TreeRow>
            <TreeRow depth={1} selected inactive icon={<img src={fileIconUrl('models.py')} alt="" className="size-4" />} trailing={<span className="text-gitDecoration-addedResourceForeground text-xs">A</span>}>
              models.py (unfocused)
            </TreeRow>
            <TreeRow depth={1} data-force="hover" icon={<img src={fileIconUrl('repository.py')} alt="" className="size-4" />}>
              repository.py (hover)
            </TreeRow>
            <TreeRow depth={1} expanded={false} dragOver icon={<img src={folderIconUrl('tests', false)} alt="" className="size-4" />}>
              tests (drag over)
            </TreeRow>
            <TreeRow depth={0} expanded={false} dimmed icon={<img src={folderIconUrl('.venv', false)} alt="" className="size-4" />}>
              .venv (ignored)
            </TreeRow>
            <TreeRow depth={0} expanded loading icon={<Folder size={14} />}>
              loading…
            </TreeRow>
            <TreeRow depth={0} disabled icon={<img src={fileIconUrl('lock.json')} alt="" className="size-4" />}>
              disabled
            </TreeRow>
          </div>
          <div className="border-editorWidget-border bg-sideBar-background w-64 rounded-md border py-1" role="listbox">
            <ListRow>Default</ListRow>
            <ListRow data-force="hover">Hover</ListRow>
            <ListRow selected>Selected</ListRow>
            <ListRow selected inactive>
              Selected, unfocused
            </ListRow>
            <ListRow data-force="focus">Focused</ListRow>
            <ListRow disabled>Disabled</ListRow>
          </div>
        </Row>
      </Section>

      <Section title="Menu · ContextMenu">
        <Row label="Menu">
          <div className="h-72">
            <MenuPanel entries={MENU} />
          </div>
          <DropdownMenu
            trigger={({ toggle, open }) => (
              <Button onClick={toggle} aria-expanded={open}>
                Dropdown <Plus size={13} />
              </Button>
            )}
            entries={MENU.slice(3, 6)}
          />
        </Row>
        <Row label="ContextMenu">
          <ContextMenu entries={CONTEXT} className="border-editorWidget-border text-descriptionForeground flex h-40 w-72 items-center justify-center rounded-md border border-dashed">
            Right-click here
          </ContextMenu>
        </Row>
      </Section>

      <Section title="Dialog · Toast · Card">
        <Row label="Dialog">
          <Dialog
            inline
            title="File changed on disk"
            footer={
              <>
                <Button variant="ghost">Compare</Button>
                <Button>Reload</Button>
                <Button variant="primary">Overwrite</Button>
              </>
            }
          >
            <p className="text-descriptionForeground">service.py was modified outside the editor. Your unsaved changes would be lost.</p>
          </Dialog>
          <Button onClick={() => setDialog(true)}>Open modal</Button>
          {dialog && (
            <Dialog
              title="Delete branch"
              onClose={() => setDialog(false)}
              footer={
                <>
                  <Button onClick={() => setDialog(false)}>Cancel</Button>
                  <Button variant="danger" onClick={() => setDialog(false)}>
                    Delete
                  </Button>
                </>
              }
            >
              <p className="text-descriptionForeground">Branch feature/orders has unmerged commits.</p>
            </Dialog>
          )}
        </Row>
        <Row label="Toast">
          <ToastStack>
            <Toast kind="info" title="Pyright is installing" message="Downloading language server…" progress={45} />
            <Toast kind="warning" title="Python interpreter not selected" message="Pick one to enable completions." actions={<Button variant="primary">Select</Button>} onClose={() => undefined} />
            <Toast kind="error" title="git is not installed" message="Install Git for Windows to use source control." actions={<><Button variant="secondary">Open download page</Button><Button variant="ghost">Dismiss</Button></>} onClose={() => undefined} />
            <Toast kind="success" title="Saved 3 files" onClose={() => undefined} />
            <Toast kind="info" title="Indexing workspace" progress />
          </ToastStack>
        </Row>
        <Row label="Card">
          <Card className="w-64">
            <div className="font-medium">API key is not set</div>
            <p className="text-descriptionForeground mt-1 text-xs">Add a key in Settings to start the agent.</p>
          </Card>
        </Row>
      </Section>

      <Section title="Progress · Spinner · Splitter · Empty state · Scrollbar">
        <Row label="Progress">
          <div className="flex w-64 flex-col gap-3">
            <ProgressBar value={30} />
            <ProgressBar value={80} />
            <ProgressBar />
          </div>
          <Spinner />
          <Spinner size={24} />
        </Row>
        <Row label="Splitter">
          <div className="bg-canvas-background flex h-16 w-64 gap-0 rounded-md p-1">
            <div className="bg-editor-background flex-1 rounded-md" />
            <Splitter />
            <div className="bg-editor-background flex-1 rounded-md" />
            <Splitter active />
            <div className="bg-editor-background flex-1 rounded-md" />
          </div>
        </Row>
        <Row label="Empty state">
          <Card className="w-72">
            <EmptyState
              icon={<Folder size={28} />}
              title="No folder opened"
              description="Open a folder to start working on a project."
              actions={<Button variant="primary">Open Folder</Button>}
            />
          </Card>
        </Row>
        <Row label="Scrollbar">
          <div className="border-editorWidget-border h-24 w-64 overflow-auto rounded-md border p-2 font-mono text-xs">
            {Array.from({ length: 20 }, (_, i) => (
              <div key={i}>line {i + 1}: the quick brown fox jumps over the lazy dog</div>
            ))}
          </div>
        </Row>
      </Section>
    </div>
  );
}
