import { Columns2, Ellipsis, Play } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { RUN_LINES } from '../../mock/terminal';
import { OutputPanel } from '../../panels/ProblemsPanel';
import { editorView, problemsView, terminalView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

const RUN_ACTIONS = (
  <>
    <button type="button" title="Run Python File" className="text-success-foreground flex items-center">
      <Play size={15} />
    </button>
    <Columns2 size={14} />
    <Ellipsis size={14} />
  </>
);

const TASK_OUTPUT = ['> Executing task: python src\\orders\\service.py', '', 'INFO  Saved order 1 for Anna', 'INFO  Saved order 2 for Борис', '', 'Task finished with exit code 0 in 1.4 s'];

export function RunScreen({ state }: ScreenProps) {
  const output = state === 'output';
  return (
    <Workbench
      panelHeight={240}
      focus={output ? 'output' : 'run'}
      editors={[[editorView('service.py', { indentGuides: 4 }, { actions: RUN_ACTIONS })]]}
      panel={[
        terminalView({ lines: RUN_LINES }, { id: 'run', title: 'Run: service.py', tab: 'terminal', active: !output }),
        problemsView(),
        { id: 'output', title: 'Output', node: <OutputPanel channel="Tasks" lines={TASK_OUTPUT} />, actions: 'terminal', active: output },
      ]}
    />
  );
}
