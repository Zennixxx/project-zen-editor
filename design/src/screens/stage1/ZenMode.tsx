import { editorView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

export function ZenMode() {
  return <Workbench layout={{ zen: true }} editors={[[editorView('service.py', { indentGuides: 4 })]]} />;
}
