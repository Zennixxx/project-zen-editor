import { Bell, CheckCheck, X } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { Workbench } from '../../shell/Workbench';
import { Button, IconButton, MenuPanel, Toast, ToastStack, Tooltip, type MenuEntry } from '../../ui';

const CONTEXT: MenuEntry[] = [
  { label: 'New File…' },
  { label: 'New Folder…' },
  { label: 'Reveal in File Explorer', shortcut: 'Shift+Alt+R' },
  { label: 'Open in Integrated Terminal' },
  { type: 'separator' },
  { label: 'Cut', shortcut: 'Ctrl+X' },
  { label: 'Copy', shortcut: 'Ctrl+C' },
  { label: 'Copy Path', shortcut: 'Shift+Alt+C', highlighted: true },
  { type: 'separator' },
  { label: 'Rename…', shortcut: 'F2' },
  { label: 'Delete', shortcut: 'Del', danger: true },
];

const SLOT = 'absolute right-2 bottom-7';
const dismiss = () => undefined;

function Toasts() {
  return (
    <ToastStack className={SLOT}>
      <Toast kind="info" title="Workspace indexed" message="14,203 files in 1.8 s" onClose={dismiss} />
      <Toast kind="warning" title="csharp-ls restarted" message="The language server crashed and was restarted." actions={<Button>Show Output</Button>} onClose={dismiss} />
      <Toast
        kind="error"
        title="Push failed"
        message="Updates were rejected because the remote contains newer work."
        actions={
          <>
            <Button variant="primary">Pull</Button>
            <Button>Show Log</Button>
          </>
        }
        onClose={dismiss}
      />
      <Toast title="Installing ruff" message="pip install ruff" progress />
    </ToastStack>
  );
}

function NotificationCenter() {
  const flat = 'w-full shadow-none';
  return (
    <div className={`${SLOT} bg-notifications-background border-notifications-border shadow-float w-[384px] rounded-lg border`}>
      <div className="flex h-8 items-center justify-between pr-1 pl-3 text-xs font-semibold tracking-wide uppercase">
        <span className="flex items-center gap-1.5">
          <Bell size={13} /> Notifications
        </span>
        <span className="flex">
          <IconButton label="Clear All" size="sm">
            <CheckCheck size={14} />
          </IconButton>
          <IconButton label="Hide" size="sm">
            <X size={14} />
          </IconButton>
        </span>
      </div>
      <div className="flex max-h-96 flex-col gap-1.5 overflow-auto p-1.5">
        <Toast kind="error" title="Push failed" message="Updates were rejected. 2 minutes ago" className={flat} onClose={dismiss} />
        <Toast kind="warning" title="csharp-ls restarted" message="5 minutes ago" className={flat} onClose={dismiss} />
        <Toast kind="success" title="Applied 3 agent edits" message="12 minutes ago" className={flat} onClose={dismiss} />
        <Toast kind="info" title="Workspace indexed" message="14,203 files. 20 minutes ago" className={flat} onClose={dismiss} />
      </div>
    </div>
  );
}

function Tooltips() {
  return (
    <>
      <div className="absolute top-1 right-[171px]">
        <Tooltip open content="Toggle Panel" shortcut="Ctrl+J">
          <span className="block size-7" />
        </Tooltip>
      </div>
      <div className="absolute bottom-0.5 left-[150px]">
        <Tooltip open side="top" content="main*, 1 commit to pull, 2 to push">
          <span className="block h-5 w-12" />
        </Tooltip>
      </div>
    </>
  );
}

export function MenusAndNotifications({ state }: ScreenProps) {
  return (
    <Workbench
      overlay={
        <>
          {state === 'context' && <MenuPanel entries={CONTEXT} className="absolute top-[176px] left-[150px] w-72" />}
          {state === 'tooltips' && <Tooltips />}
          {state === 'toasts' && <Toasts />}
          {state === 'center' && <NotificationCenter />}
        </>
      }
    />
  );
}
