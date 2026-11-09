import type { ScreenProps } from '../../app/screen';
import { RunDebugStart } from '../../panels/DebugViews';
import { sidebarView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

export function RunDebugView({ state }: ScreenProps) {
  return <Workbench activity="Run and Debug" focus="sidebar" sidebar={sidebarView('Run and Debug', <RunDebugStart empty={state === 'empty'} />)} />;
}
