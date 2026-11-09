import { editorView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

export function QuickDiff() {
  return (
    <Workbench
      panel={null}
      editors={[
        [
          editorView('service.py', {
            indentGuides: 4,
            activeLine: 39,
            revealLine: 14,
            quickDiff: { 21: 'added', 22: 'added', 23: 'added', 29: 'modified', 37: 'modified', 39: 'modified', 41: 'deleted' },
          }),
        ],
      ]}
    />
  );
}
