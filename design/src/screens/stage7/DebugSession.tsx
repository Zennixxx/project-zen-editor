import { DebugPanes, DebugToolbar } from '../../panels/DebugViews';
import { sidebarView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { DEBUG_PANEL, DEBUG_STATUS, PAUSED_EDITOR } from './session';

export function DebugSession() {
  return <Workbench activity="Run and Debug" sidebar={sidebarView('Run and Debug', <DebugPanes />)} editors={PAUSED_EDITOR} panel={DEBUG_PANEL} status={DEBUG_STATUS} overlay={<DebugToolbar />} />;
}
