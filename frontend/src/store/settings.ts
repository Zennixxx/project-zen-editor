import { useEffect } from 'react';
import { create } from 'zustand';
import { EVENTS, onEvent } from '../services/events';
import { readSettings as readFiles, writeSettings } from '../services/settings';
import { DEFAULT_WORKSPACE_SETTINGS, defaultUserSettings, readSettings, updateSettingsText, type SettingsSources, type ThemeSettings } from '../theme/settings';

interface SettingsStore {
  sources: SettingsSources;
  /** Writes one value into the user `settings.json`; `undefined` removes the key. */
  setValue: (path: string[], value: unknown) => void;
}

export const useSettings = create<SettingsStore>((set, get) => ({
  sources: { user: defaultUserSettings(), workspace: DEFAULT_WORKSPACE_SETTINGS },
  setValue: (path, value) => {
    const user = updateSettingsText(get().sources.user, path, value);
    set({ sources: { ...get().sources, user } });
    void writeSettings('user', user).catch((error: unknown) => console.error('save settings', error));
  },
}));

async function reload(): Promise<void> {
  const files = await readFiles();
  if (!files.user) {
    const user = defaultUserSettings();
    await writeSettings('user', user);
    useSettings.setState({ sources: { user, workspace: files.workspace || DEFAULT_WORKSPACE_SETTINGS } });
    return;
  }
  useSettings.setState({ sources: { user: files.user, workspace: files.workspace || DEFAULT_WORKSPACE_SETTINGS } });
}

/** Loads settings once and follows external edits of the settings files. */
export function useSettingsSync(): void {
  useEffect(() => {
    const load = () => void reload().catch((error: unknown) => console.error('load settings', error));
    load();
    return onEvent(EVENTS.settingsChanged, load);
  }, []);
}

export function useThemeSettings(): ThemeSettings {
  return readSettings(useSettings((s) => s.sources));
}
