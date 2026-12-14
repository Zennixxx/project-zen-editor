import { writeSettings } from '../../services/settings';
import { notify } from '../../store/notifications';
import { useSettings } from '../../store/settings';
import { useWorkspace } from '../../store/workspace';
import { updateSettingsText } from '../../theme/settings';

/** Writes one key into the workspace `settings.json`; `undefined` removes it. Needs an open folder. */
export function setWorkspaceSetting(key: string, value: string | undefined): void {
  if (!useWorkspace.getState().folder) {
    notify('warning', 'Open a folder first', 'This setting is stored in the workspace.');
    return;
  }
  const { sources } = useSettings.getState();
  const workspace = updateSettingsText(sources.workspace, [key], value);
  useSettings.setState({ sources: { ...sources, workspace } });
  void writeSettings('workspace', workspace).catch((error: unknown) => notify('error', 'Could not save workspace settings', String(error).replace(/^Error: /, '')));
}
