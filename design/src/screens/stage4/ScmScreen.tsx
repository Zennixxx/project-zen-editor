import type { ScreenProps } from '../../app/screen';
import { ScmView } from '../../panels/ScmView';
import { sidebarView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

export function ScmScreen({ state }: ScreenProps) {
  return <Workbench activity="Source Control" activityBadges={{ 'Source Control': 7 }} sidebar={sidebarView('Source Control', <ScmView amend={state === 'amend'} />)} focus="sidebar" />;
}
