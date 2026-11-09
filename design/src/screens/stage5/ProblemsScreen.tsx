import { editorView, outputView, problemsView, terminalView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

export function ProblemsScreen() {
  return (
    <Workbench
      focus="problems"
      panelHeight={250}
      panel={[terminalView(), problemsView({ active: true }), outputView()]}
      editors={[
        [
          editorView('service.py', {
            indentGuides: 4,
            revealLine: 26,
            activeLine: 28,
            squiggles: [
              { line: 28, from: 30, to: 40, kind: 'error' },
              { line: 41, from: 31, to: 90, kind: 'warning' },
            ],
          }),
        ],
      ]}
    />
  );
}
