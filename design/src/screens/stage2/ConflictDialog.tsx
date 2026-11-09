import { editorView } from '../../panels/views';
import { Backdrop } from '../../shell/QuickPick';
import { Workbench } from '../../shell/Workbench';
import { Button, Dialog } from '../../ui';

export function ConflictDialog() {
  return (
    <Workbench
      editors={[[editorView('service.py', { indentGuides: 4 }, { dirty: true })]]}
      overlay={
        <Backdrop>
          <Dialog
            inline
            title="File changed on disk"
            footer={
              <>
                <Button>Compare</Button>
                <Button variant="danger">Overwrite</Button>
                <Button variant="primary">Reload</Button>
              </>
            }
          >
            <p>
              <span className="font-mono text-xs">src/orders/service.py</span> was modified outside the editor while it has unsaved changes.
            </p>
            <p className="text-descriptionForeground mt-2 text-xs">Reload discards your edits. Overwrite replaces the version on disk.</p>
          </Dialog>
        </Backdrop>
      }
    />
  );
}
