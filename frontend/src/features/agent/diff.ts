import { popoutParams } from '../../services/window';
import { getDock } from '../../workbench/dockInstance';
import { openInEditor } from '../explorer/actions';
import { baseName } from '../explorer/store';

export interface AgentDiffParams {
  conversationId: string;
  path: string;
}

export const AGENT_DIFF_PREFIX = 'agentdiff::';

/** Opens the proposed edit of a file as a diff tab. A popout has no editor area, so it opens the file in the main window. */
export function openAgentDiff(params: AgentDiffParams): void {
  const dock = getDock();
  if (popoutParams() || !dock) {
    openInEditor(params.path, false);
    return;
  }
  const id = `${AGENT_DIFF_PREFIX}${params.conversationId}::${params.path}`;
  const existing = dock.api.getPanel(id);
  if (existing) {
    existing.api.setActive();
    return;
  }
  const group = dock.editorGroup();
  dock.api.addPanel({
    id,
    component: 'agentdiff',
    tabComponent: 'editor',
    title: `${baseName(params.path)} (Agent edit)`,
    params: { ...params },
    position: group ? { referenceGroup: group } : undefined,
  });
  dock.api.getPanel('welcome')?.api.close();
}
