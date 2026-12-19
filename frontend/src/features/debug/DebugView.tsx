import { Bug, ChevronRight, CircleDot, Play, Plus, Settings, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { Breakpoint, VariableInfo, WatchEntry } from '../../services/dap';
import { useWorkspace } from '../../store/workspace';
import { Badge, Button, Checkbox, EmptyState, IconButton, Input, ListRow, Select, cn } from '../../ui';
import { openInEditor } from '../explorer/actions';
import { baseName } from '../explorer/store';
import { builtInConfigs, formatFrameLocation } from './model';
import {
  addWatch,
  clearBreakpoints,
  editBreakpointCondition,
  loadVariables,
  openOrCreateLaunchJson,
  removeBreakpoint,
  removeWatch,
  selectFrame,
  selectThread,
  setBreakpointEnabled,
  setSelectedConfig,
  startDebug,
  startDebugging,
  useDebug,
} from './store';

function Section({ title, count, actions, children }: { title: string; count?: number; actions?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="flex flex-col">
      <div
        className="text-sideBarSectionHeader-foreground group/sec h-row hover:bg-list-hoverBackground flex cursor-default items-center gap-1 pr-2 pl-1 text-[11px] font-semibold tracking-wide uppercase"
        onClick={() => setOpen((v) => !v)}
      >
        <ChevronRight size={14} className={cn('shrink-0 transition-transform', open && 'rotate-90')} />
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {actions && (
          <span className="text-descriptionForeground hidden items-center group-hover/sec:flex" onClick={(e) => e.stopPropagation()}>
            {actions}
          </span>
        )}
        {count !== undefined && <Badge tone="neutral">{count}</Badge>}
      </div>
      {open && children}
    </div>
  );
}

function VariableNode({ item, depth }: { item: VariableInfo; depth: number }) {
  const [open, setOpen] = useState(false);
  const children = useDebug((s) => s.expandedVars[item.variablesReference]);
  const loading = useDebug((s) => s.loadingVars[item.variablesReference]);
  const hasChildren = item.variablesReference > 0;

  const toggle = () => {
    if (!hasChildren) return;
    const next = !open;
    setOpen(next);
    if (next && !children) void loadVariables(item.variablesReference);
  };

  return (
    <>
      <ListRow
        indent={8 + depth * 12}
        className="font-mono text-xs"
        title={item.type ? `${item.name}: ${item.value} (${item.type})` : `${item.name}: ${item.value}`}
        leading={<span className="flex w-3.5 shrink-0 justify-center">{hasChildren && <ChevronRight size={13} className={cn('transition-transform', open && 'rotate-90')} />}</span>}
        onClick={toggle}
      >
        <span className="text-debug-variableNameForeground">{item.name}</span>
        <span className="text-descriptionForeground">: </span>
        <span>{item.value}</span>
      </ListRow>
      {open && loading && (
        <div className="text-descriptionForeground py-0.5 text-xs" style={{ paddingLeft: 26 + depth * 12 }}>
          Loading…
        </div>
      )}
      {open && children?.map((child, idx) => <VariableNode key={`${child.name}:${child.variablesReference}:${idx}`} item={child} depth={depth + 1} />)}
    </>
  );
}

function ScopeNode({ name, variablesReference, defaultOpen }: { name: string; variablesReference: number; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const locals = useDebug((s) => s.snapshot.locals);
  const expanded = useDebug((s) => s.expandedVars[variablesReference]);
  const items = defaultOpen ? locals : expanded;

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !items && variablesReference > 0) void loadVariables(variablesReference);
  };

  return (
    <>
      <ListRow
        indent={8}
        className="text-xs"
        leading={
          <span className="flex w-3.5 shrink-0 justify-center">
            <ChevronRight size={13} className={cn('transition-transform', open && 'rotate-90')} />
          </span>
        }
        onClick={toggle}
      >
        <span className="font-medium">{name}</span>
      </ListRow>
      {open && items?.map((item, idx) => <VariableNode key={`${item.name}:${item.variablesReference}:${idx}`} item={item} depth={1} />)}
    </>
  );
}

function BreakpointRow({ bp, activeSession }: { bp: Breakpoint; activeSession: boolean }) {
  const file = baseName(bp.path);
  return (
    <ListRow
      indent={12}
      className="group/row"
      dimmed={activeSession && !bp.verified}
      title={bp.message ? `${bp.path}:${bp.line} — ${bp.message}` : `${bp.path}:${bp.line}`}
      leading={<Checkbox checked={bp.enabled} onChange={(e) => void setBreakpointEnabled(bp.id, e.target.checked)} onClick={(e) => e.stopPropagation()} />}
      trailing={
        <span className="flex items-center gap-1">
          <span className="hidden items-center group-hover/row:flex" onClick={(e) => e.stopPropagation()}>
            <IconButton label="Edit Condition" size="sm" className="size-5" onClick={() => void editBreakpointCondition(bp)}>
              <Settings size={12} />
            </IconButton>
            <IconButton label="Remove Breakpoint" size="sm" className="size-5" onClick={() => void removeBreakpoint(bp.id)}>
              <Trash2 size={12} />
            </IconButton>
          </span>
          <span className="text-descriptionForeground text-xs">{bp.line}</span>
        </span>
      }
      onClick={() => openInEditor(bp.path, true, { line: bp.line, column: 1, length: 0 })}
    >
      <span>{file}</span>
      {bp.condition && <span className="text-descriptionForeground ml-1.5 font-mono text-xs">if {bp.condition}</span>}
    </ListRow>
  );
}

function WatchRow({ watch }: { watch: WatchEntry }) {
  const [open, setOpen] = useState(false);
  const children = useDebug((s) => s.expandedVars[watch.variablesReference]);
  const hasChildren = watch.variablesReference > 0;

  const toggle = () => {
    if (!hasChildren) return;
    const next = !open;
    setOpen(next);
    if (next && !children) void loadVariables(watch.variablesReference);
  };

  return (
    <>
      <ListRow
        indent={8}
        className="group/row font-mono text-xs"
        leading={<span className="flex w-3.5 shrink-0 justify-center">{hasChildren && <ChevronRight size={13} className={cn('transition-transform', open && 'rotate-90')} />}</span>}
        trailing={
          <span className="hidden items-center group-hover/row:flex" onClick={(e) => e.stopPropagation()}>
            <IconButton label="Remove Watch" size="sm" className="size-5" onClick={() => void removeWatch(watch.id)}>
              <Trash2 size={12} />
            </IconButton>
          </span>
        }
        onClick={toggle}
      >
        <span>{watch.expression}</span>
        {(watch.value || watch.error) && <span className="text-descriptionForeground"> = </span>}
        {watch.error ? <span className="text-errorForeground">{watch.error}</span> : <span>{watch.value}</span>}
      </ListRow>
      {open && children?.map((child, idx) => <VariableNode key={`${child.name}:${child.variablesReference}:${idx}`} item={child} depth={1} />)}
    </>
  );
}

export function DebugView() {
  useEffect(startDebug, []);
  const folder = useWorkspace((s) => s.folder);
  const snapshot = useDebug((s) => s.snapshot);
  const configs = useDebug((s) => s.configs);
  const hasLaunchFile = useDebug((s) => s.hasLaunchFile);
  const selectedConfig = useDebug((s) => s.selectedConfig);
  const [addingWatch, setAddingWatch] = useState(false);
  const [watchDraft, setWatchDraft] = useState('');

  if (!folder) {
    return (
      <div className="wb-side flex h-full items-center justify-center">
        <EmptyState icon={<Bug size={24} />} title="No folder open" description="Open a folder to configure and run debugging." />
      </div>
    );
  }

  const allConfigs = configs.length > 0 ? configs : builtInConfigs(null, folder);
  const currentValue = allConfigs.some((c) => c.name === selectedConfig) ? selectedConfig : (allConfigs[0]?.name ?? '');
  const options = [...allConfigs.map((c) => ({ value: c.name, label: c.name })), { value: '__add__', label: 'Add Configuration…' }];
  const activeSession = snapshot.state !== 'idle';
  const showEmpty = !activeSession && !hasLaunchFile && snapshot.breakpoints.length === 0 && snapshot.watches.length === 0;

  if (showEmpty) {
    return (
      <div className="wb-side flex h-full items-center justify-center">
        <EmptyState
          icon={<Bug size={28} />}
          title="No launch configuration"
          description="Create a .zen/launch.json, or start the current file with the default debugger."
          actions={
            <>
              <Button variant="primary" onClick={() => void startDebugging()}>
                Run and Debug
              </Button>
              <Button onClick={() => void openOrCreateLaunchJson()}>Create launch.json</Button>
            </>
          }
        />
      </div>
    );
  }

  const submitWatch = () => {
    const expr = watchDraft.trim();
    setAddingWatch(false);
    setWatchDraft('');
    if (expr) void addWatch(expr);
  };

  return (
    <div className="wb-side flex h-full flex-col">
      <div className="flex shrink-0 gap-1.5 px-3 pt-1 pb-2">
        <Select
          className="min-w-0 flex-1"
          value={currentValue}
          options={options}
          onChange={(val) => {
            if (val === '__add__') void openOrCreateLaunchJson();
            else setSelectedConfig(val);
          }}
        />
        <IconButton label="Start Debugging (F5)" className="text-debug-continueForeground" onClick={() => void startDebugging()}>
          <Play size={14} />
        </IconButton>
        <IconButton label="Open launch.json" onClick={() => void openOrCreateLaunchJson()}>
          <Settings size={14} />
        </IconButton>
      </div>

      <div className="min-h-0 flex-1 overflow-auto pb-1">
        {activeSession && (
          <Section title="Variables">
            {snapshot.scopes.length === 0 ? (
              <div className="text-descriptionForeground px-3 py-1 text-xs">{snapshot.state === 'paused' ? 'No variables' : 'Running…'}</div>
            ) : (
              snapshot.scopes.map((scope, idx) => (
                <ScopeNode key={`${scope.name}:${scope.variablesReference}`} name={scope.name} variablesReference={scope.variablesReference} defaultOpen={idx === 0} />
              ))
            )}
          </Section>
        )}

        {(activeSession || snapshot.watches.length > 0) && (
          <Section
            title="Watch"
            actions={
              <IconButton
                label="Add Expression"
                size="sm"
                className="size-5"
                onClick={() => {
                  setAddingWatch(true);
                  setWatchDraft('');
                }}
              >
                <Plus size={13} />
              </IconButton>
            }
          >
            {addingWatch && (
              <div className="px-2 py-1">
                <Input
                  autoFocus
                  value={watchDraft}
                  onChange={(e) => setWatchDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') submitWatch();
                    else if (e.key === 'Escape') setAddingWatch(false);
                  }}
                  onBlur={submitWatch}
                  placeholder="Expression to watch"
                />
              </div>
            )}
            {snapshot.watches.map((w) => (
              <WatchRow key={w.id} watch={w} />
            ))}
          </Section>
        )}

        {activeSession && (
          <Section title="Call Stack">
            {snapshot.threads.length > 1 &&
              snapshot.threads.map((t) => (
                <ListRow
                  key={`thread:${t.id}`}
                  indent={12}
                  selected={t.id === snapshot.threadId && snapshot.frames.length === 0}
                  onClick={() => void selectThread(t.id)}
                >
                  <span className="font-medium">{t.name || `Thread #${t.id}`}</span>
                </ListRow>
              ))}
            {snapshot.frames.length === 0 ? (
              <div className="text-descriptionForeground px-3 py-1 text-xs">{snapshot.state === 'paused' ? 'No stack frames' : 'Running…'}</div>
            ) : (
              snapshot.frames.map((frame) => {
                const current = frame.id === snapshot.activeFrameId;
                return (
                  <ListRow
                    key={frame.id}
                    indent={22}
                    selected={current}
                    inactive
                    dimmed={frame.subtle}
                    leading={current ? <CircleDot size={12} className="text-debug-pausedForeground shrink-0" /> : undefined}
                    trailing={<span className="text-descriptionForeground text-xs">{formatFrameLocation(frame, folder)}</span>}
                    onClick={() => {
                      void selectFrame(frame.id);
                      if (frame.path && frame.line > 0) openInEditor(frame.path, true, { line: frame.line, column: Math.max(1, frame.column), length: 0 });
                    }}
                  >
                    {frame.name}
                  </ListRow>
                );
              })
            )}
          </Section>
        )}

        <Section
          title="Breakpoints"
          count={snapshot.breakpoints.length}
          actions={
            snapshot.breakpoints.length > 0 ? (
              <IconButton label="Remove All Breakpoints" size="sm" className="size-5" onClick={() => void clearBreakpoints()}>
                <Trash2 size={13} />
              </IconButton>
            ) : undefined
          }
        >
          {snapshot.breakpoints.length === 0 ? (
            <div className="text-descriptionForeground px-3 py-1 text-xs">Click the editor gutter to add breakpoints.</div>
          ) : (
            snapshot.breakpoints.map((bp) => <BreakpointRow key={bp.id} bp={bp} activeSession={activeSession} />)
          )}
        </Section>
      </div>
    </div>
  );
}
