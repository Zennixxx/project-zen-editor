import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  DEFAULT_WORKSPACE_SETTINGS,
  defaultUserSettings,
  readSettings,
  updateSettingsText,
  type SettingsScope,
  type SettingsSources,
  type ThemeSettings,
} from '../theme/settings';

export type WindowPresetId = '1366' | '1920' | '2560' | 'fill';

export const WINDOW_PRESETS: Record<WindowPresetId, { label: string; size: { w: number; h: number } | null }> = {
  '1366': { label: '1366', size: { w: 1366, h: 768 } },
  '1920': { label: '1920', size: { w: 1920, h: 1080 } },
  '2560': { label: '2560', size: { w: 2560, h: 1440 } },
  fill: { label: 'Fill', size: null },
};

export interface LayoutOptions {
  sidebar: 'left' | 'right';
  panel: 'bottom' | 'right';
  sidebarOpen: boolean;
  panelOpen: boolean;
  agent: boolean;
  zen: boolean;
}

export const DEFAULT_LAYOUT: LayoutOptions = {
  sidebar: 'left',
  panel: 'bottom',
  sidebarOpen: true,
  panelOpen: true,
  agent: true,
  zen: false,
};

export interface DesignSettings {
  /** `settings.json` text per scope: the single source of truth for accent, fonts and color overrides. */
  settings: SettingsSources;
  settingsDrawerOpen: boolean;
  windowPreset: WindowPresetId;
  toolbarOpen: boolean;
  layout: LayoutOptions;
}

export const DEFAULT_SETTINGS: DesignSettings = {
  settings: { user: defaultUserSettings(), workspace: DEFAULT_WORKSPACE_SETTINGS },
  settingsDrawerOpen: false,
  windowPreset: '1366',
  toolbarOpen: true,
  layout: DEFAULT_LAYOUT,
};

interface DesignStore extends DesignSettings {
  set: (patch: Partial<DesignSettings>) => void;
  setSettingsText: (scope: SettingsScope, text: string) => void;
  /** Writes one value into the user `settings.json`; `undefined` removes the key. */
  setSetting: (path: string[], value: unknown) => void;
  reset: () => void;
}

export const useDesign = create<DesignStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      set: (patch) => set(patch),
      setSettingsText: (scope, text) => set((s) => ({ settings: { ...s.settings, [scope]: text } })),
      setSetting: (path, value) => set((s) => ({ settings: { ...s.settings, user: updateSettingsText(s.settings.user, path, value) } })),
      reset: () => set(DEFAULT_SETTINGS),
    }),
    // Version 5 moved accent, font sizes and ligatures into the settings.json text.
    {
      name: 'zen-design',
      version: 5,
      migrate: (persisted) => {
        const old = (persisted ?? {}) as Partial<DesignSettings> & { accent?: string; uiSize?: number; codeSize?: number; ligatures?: boolean };
        return {
          ...DEFAULT_SETTINGS,
          settings: {
            user: defaultUserSettings({ accent: old.accent, uiSize: old.uiSize, codeSize: old.codeSize, ligatures: old.ligatures }),
            workspace: DEFAULT_WORKSPACE_SETTINGS,
          },
          windowPreset: old.windowPreset ?? DEFAULT_SETTINGS.windowPreset,
          toolbarOpen: old.toolbarOpen ?? DEFAULT_SETTINGS.toolbarOpen,
          layout: old.layout ?? DEFAULT_SETTINGS.layout,
        };
      },
    },
  ),
);

export function useThemeSettings(): ThemeSettings {
  return readSettings(useDesign((s) => s.settings));
}
