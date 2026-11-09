import type { ComponentProps } from 'react';
import type { ViewSpec } from '../shell/Workbench';
import { ChatPanel } from './ChatPanel';
import { EditorPanel } from './EditorPanel';
import { ExplorerPanel } from './Explorer';
import { OutputPanel, ProblemsPanel } from './ProblemsPanel';
import { TerminalPanel } from './TerminalPanel';

type EditorProps = Omit<ComponentProps<typeof EditorPanel>, 'file'>;

export function editorView(file: string, code: EditorProps = {}, spec: Partial<ViewSpec> = {}): ViewSpec {
  return { id: file, title: file, node: <EditorPanel file={file} {...code} />, actions: 'editor', ...spec };
}

export function explorerView(props: ComponentProps<typeof ExplorerPanel> = {}): ViewSpec {
  return { id: 'explorer', title: 'Explorer', node: <ExplorerPanel {...props} /> };
}

export function sidebarView(title: string, node: ViewSpec['node']): ViewSpec {
  return { id: 'sidebar', title, node };
}

export function agentView(node: ViewSpec['node'] = <ChatPanel />): ViewSpec {
  return { id: 'chat', title: 'Agent', node, actions: 'chat' };
}

export function terminalView(props: ComponentProps<typeof TerminalPanel> = {}, spec: Partial<ViewSpec> = {}): ViewSpec {
  return { id: 'terminal', title: 'Terminal', node: <TerminalPanel {...props} />, actions: 'terminal', ...spec };
}

export const problemsView = (spec: Partial<ViewSpec> = {}): ViewSpec => ({ id: 'problems', title: 'Problems 3', node: <ProblemsPanel />, actions: 'terminal', ...spec });
export const outputView = (spec: Partial<ViewSpec> = {}): ViewSpec => ({ id: 'output', title: 'Output', node: <OutputPanel />, actions: 'terminal', ...spec });

export const DEFAULT_EDITORS: ViewSpec[][] = [
  [editorView('service.py', { indentGuides: 4 }), editorView('models.py', {}, { preview: true })],
  [editorView('routes.ts', { indentGuides: 2 }, { dirty: true, active: true }), editorView('README.md')],
];

export const DEFAULT_PANEL: ViewSpec[] = [terminalView(), problemsView(), outputView()];
