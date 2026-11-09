import { Workbench } from '../../shell/Workbench';
import { Button, Toast } from '../../ui';

export function MissingServer() {
  return (
    <Workbench
      overlay={
        <div className="absolute right-2 bottom-7">
          <Toast
            kind="warning"
            title="basedpyright is not installed"
            message="Python completion, hover and diagnostics are unavailable."
            onClose={() => undefined}
            actions={
              <div className="flex w-full flex-col gap-2">
                <code className="bg-input-background rounded-sm px-2 py-1 font-mono text-xs">pip install basedpyright ruff</code>
                <div className="flex gap-2">
                  <Button variant="primary">Run in terminal</Button>
                  <Button>Copy command</Button>
                </div>
              </div>
            }
          />
        </div>
      }
    />
  );
}
