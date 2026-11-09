import { DebugPanes } from '../../panels/DebugViews';
import { sidebarView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';
import { DEBUG_STATUS, PAUSED_EDITOR } from './session';

export function DebugPanesScreen() {
  return <Workbench activity="Run and Debug" focus="sidebar" sidebarWidth={340} sidebar={sidebarView('Run and Debug', <DebugPanes />)} editors={PAUSED_EDITOR} panel={null} status={DEBUG_STATUS} />;
}
