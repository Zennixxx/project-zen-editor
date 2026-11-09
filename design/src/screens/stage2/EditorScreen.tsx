import type { ScreenProps } from '../../app/screen';
import { editorView } from '../../panels/views';
import { Workbench, type ViewSpec } from '../../shell/Workbench';

const OVERFLOW_NAMES = ['repository.py', 'worker.py', 'events.py', 'schemas.py', 'settings.py', 'metrics.py', 'cache.py', 'auth.py', 'tasks.py', 'cli.py'];

function groups(state: string): ViewSpec[][] {
  const service = editorView('service.py', { indentGuides: 4, symbol: 'process' });
  switch (state) {
    case 'overflow':
      return [[service, ...OVERFLOW_NAMES.map((name) => editorView('models.py', { indentGuides: 4 }, { id: name, title: name }))]];
    case 'split':
      return [[service], [editorView('models.py', { indentGuides: 4 })], [editorView('routes.ts', { indentGuides: 2 }, { dirty: true })]];
    case 'gutter':
      return [[editorView('service.py', { indentGuides: 4, minimap: true, selections: [{ line: 22, from: 8, to: 16 }], symbol: 'Order › total', activeLine: 22 })]];
    default:
      return [
        [
          editorView('pyproject.toml', {}, { pinned: true }),
          { ...service, active: true },
          editorView('models.py', {}, { preview: true }),
          editorView('routes.ts', { indentGuides: 2 }, { dirty: true }),
        ],
      ];
  }
}

export function EditorScreen({ state }: ScreenProps) {
  return <Workbench editors={groups(state)} panel={state === 'gutter' ? null : undefined} />;
}
