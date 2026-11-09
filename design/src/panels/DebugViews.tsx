import { ArrowDownToDot, ArrowUpFromDot, Bug, ChevronRight, Circle, CircleDot, Pause, Play, Plus, Redo, RotateCw, Settings, Square } from 'lucide-react';
import type { ReactNode } from 'react';
import { BREAKPOINTS, CALL_STACK, CONSOLE_LINES, VARIABLES, WATCHES, type VariableNode } from '../mock/workspace';
import { Button, Checkbox, EmptyState, IconButton, Input, ListRow, Select } from '../ui';
import { Section, SideView } from './Section';

export const BREAKPOINT = <span className="bg-debug-breakpointForeground size-2.5 rounded-full" />;
export const BREAKPOINT_DISABLED = <Circle size={10} className="text-debug-breakpointDisabledForeground" />;
export const BREAKPOINT_CONDITIONAL = (
  <span className="bg-debug-breakpointForeground text-debug-breakpointGlyphForeground flex size-2.5 items-center justify-center rounded-full text-[8px] leading-none font-bold">=</span>
);
export const PAUSED_ARROW = <Play size={11} className="fill-debug-pausedForeground text-debug-pausedForeground" />;

function Config() {
  return (
    <div className="flex gap-1.5 px-3 pt-1 pb-2">
      <Select
        className="min-w-0 flex-1"
        value="py"
        options={[
          { value: 'py', label: 'Python: Current File' },
          { value: 'cs', label: '.NET: Orders.Api' },
          { value: 'add', label: 'Add Configuration…' },
        ]}
      />
      <IconButton label="Start Debugging" className="text-debug-continueForeground">
        <Play size={14} />
      </IconButton>
      <IconButton label="Open launch.json">
        <Settings size={14} />
      </IconButton>
    </div>
  );
}

export function RunDebugStart({ empty }: { empty?: boolean }) {
  return (
    <SideView>
      {empty ? (
        <EmptyState
          icon={<Bug size={28} />}
          title="No launch configuration"
          description="Create a .zen/launch.json, or start the current file with the default debugger."
          actions={
            <>
              <Button variant="primary">Run and Debug</Button>
              <Button>Create launch.json</Button>
            </>
          }
        />
      ) : (
        <>
          <Config />
          <Section title="Breakpoints" count={BREAKPOINTS.length}>
            <BreakpointList />
          </Section>
        </>
      )}
    </SideView>
  );
}

function BreakpointList() {
  return (
    <>
      {BREAKPOINTS.map((b) => (
        <ListRow key={`${b.file}${b.line}`} indent={12} leading={<Checkbox defaultChecked={b.enabled} />} trailing={<span className="text-descriptionForeground text-xs">{b.line}</span>}>
          {b.file}
          {b.condition && <span className="text-descriptionForeground ml-1.5 font-mono text-xs">if {b.condition}</span>}
        </ListRow>
      ))}
    </>
  );
}

function VariableRow({ node, depth }: { node: VariableNode; depth: number }) {
  const folder = node.children !== undefined;
  return (
    <>
      <ListRow
        indent={8 + depth * 12}
        leading={<span className="flex w-3.5 shrink-0 justify-center">{folder && <ChevronRight size={13} className={node.open ? 'rotate-90' : ''} />}</span>}
        className="font-mono text-xs"
      >
        <span className="text-debug-variableNameForeground">{node.name}</span>
        <span className="text-descriptionForeground">: </span>
        {node.value}
      </ListRow>
      {node.open && node.children?.map((child) => <VariableRow key={child.name} node={child} depth={depth + 1} />)}
    </>
  );
}

export function DebugPanes() {
  return (
    <SideView>
      <Config />
      <div className="min-h-0 flex-1 overflow-auto pb-1">
        <Section title="Variables">
          {VARIABLES.map((node) => (
            <VariableRow key={node.name} node={node} depth={0} />
          ))}
        </Section>
        <Section title="Watch" actions={<Plus size={13} />}>
          {WATCHES.map((w) => (
            <ListRow key={w.name} indent={22} className="font-mono text-xs">
              {w.name}
              <span className="text-descriptionForeground"> = </span>
              <span className={w.error ? 'text-errorForeground' : ''}>{w.value}</span>
            </ListRow>
          ))}
        </Section>
        <Section title="Call Stack">
          {CALL_STACK.map((f) => (
            <ListRow
              key={f.name}
              indent={22}
              selected={f.current}
              inactive
              dimmed={f.dim}
              leading={f.current ? <CircleDot size={12} className="text-debug-pausedForeground shrink-0" /> : undefined}
              trailing={<span className="text-descriptionForeground text-xs">{f.location}</span>}
            >
              {f.name}
            </ListRow>
          ))}
        </Section>
        <Section title="Breakpoints" count={BREAKPOINTS.length}>
          <BreakpointList />
        </Section>
      </div>
    </SideView>
  );
}

function ToolButton({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <IconButton label={label} size="sm" className={className}>
      {children}
    </IconButton>
  );
}

/** Floating toolbar shown over the editor while a session is active. */
export function DebugToolbar() {
  return (
    <div className="bg-editorWidget-background border-editorWidget-border shadow-float absolute top-11 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-lg border p-0.5">
      <ToolButton label="Continue (F5)" className="text-debug-continueForeground">
        <Play size={14} />
      </ToolButton>
      <ToolButton label="Pause (F6)">
        <Pause size={14} />
      </ToolButton>
      <ToolButton label="Step Over (F10)">
        <Redo size={14} />
      </ToolButton>
      <ToolButton label="Step Into (F11)">
        <ArrowDownToDot size={14} />
      </ToolButton>
      <ToolButton label="Step Out (Shift+F11)">
        <ArrowUpFromDot size={14} />
      </ToolButton>
      <ToolButton label="Restart (Ctrl+Shift+F5)" className="text-debug-continueForeground">
        <RotateCw size={14} />
      </ToolButton>
      <ToolButton label="Stop (Shift+F5)" className="text-debug-stopForeground">
        <Square size={14} />
      </ToolButton>
    </div>
  );
}

const CONSOLE_TONE = {
  in: 'text-foreground',
  out: 'text-debug-consoleOutputForeground',
  err: 'text-debug-consoleErrorForeground',
  log: 'text-descriptionForeground',
};

export function DebugConsole() {
  return (
    <div className="bg-panel-background flex h-full flex-col font-mono text-xs leading-5">
      <div className="min-h-0 flex-1 overflow-auto px-3 py-1.5">
        {CONSOLE_LINES.map((line, i) => (
          <div key={i} className={`whitespace-pre ${CONSOLE_TONE[line.kind]}`}>
            {line.kind === 'in' ? '> ' : ''}
            {line.text}
          </div>
        ))}
      </div>
      <div className="shrink-0 px-2 pb-2">
        <Input placeholder="Evaluate expression" leading={<ChevronRight size={13} />} />
      </div>
    </div>
  );
}
