import { useEffect } from 'react';
import { create } from 'zustand';
import { EVENTS, onEvent } from '../services/events';
import { deleteTheme, listThemes, pickAndImportTheme, type ImportedTheme } from '../services/settings';
import { SETTING, THEME_NAME } from '../theme/settings';
import { parseVscodeTheme, type ParsedVscodeTheme } from '../theme/vscodeTheme';
import { useSettings } from './settings';

interface ThemesStore {
  imported: ImportedTheme[];
  parsedCache: Map<string, ParsedVscodeTheme>;
  loadThemes: () => Promise<void>;
  importNewTheme: () => Promise<ImportedTheme | null>;
  removeTheme: (id: string) => Promise<void>;
  getActiveParsedTheme: (themeName: string) => ParsedVscodeTheme | undefined;
}

export const useThemes = create<ThemesStore>((set, get) => ({
  imported: [],
  parsedCache: new Map(),

  loadThemes: async () => {
    try {
      const themes = await listThemes();
      const cache = new Map<string, ParsedVscodeTheme>();
      for (const t of themes) {
        if (t.raw) {
          cache.set(t.name, parseVscodeTheme(t.raw, t.name));
        }
      }
      set({ imported: themes, parsedCache: cache });
    } catch (error) {
      console.error('load themes failed', error);
    }
  },

  importNewTheme: async () => {
    try {
      const theme = await pickAndImportTheme();
      if (theme) {
        await get().loadThemes();
        useSettings.getState().setValue([SETTING.theme], theme.name);
        return theme;
      }
      return null;
    } catch (error) {
      console.error('import theme failed', error);
      return null;
    }
  },

  removeTheme: async (id: string) => {
    try {
      const target = get().imported.find((t) => t.id === id);
      await deleteTheme(id);
      await get().loadThemes();

      // If active theme was the removed theme, revert to default Zen Dark.
      const currentTheme = (useSettings.getState().sources.user as string | undefined) ?? '';
      if (target && currentTheme.includes(target.name)) {
        useSettings.getState().setValue([SETTING.theme], THEME_NAME);
      }
    } catch (error) {
      console.error('delete theme failed', error);
    }
  },

  getActiveParsedTheme: (themeName: string) => {
    if (!themeName || themeName === THEME_NAME) return undefined;
    const cached = get().parsedCache.get(themeName);
    if (cached) return cached;
    const found = get().imported.find((t) => t.name === themeName);
    if (found?.raw) {
      const parsed = parseVscodeTheme(found.raw, found.name);
      get().parsedCache.set(themeName, parsed);
      return parsed;
    }
    return undefined;
  },
}));

/** Loads imported themes once and listens to external theme additions/removals. */
export function useThemesSync(): void {
  useEffect(() => {
    const load = () => void useThemes.getState().loadThemes();
    load();
    return onEvent(EVENTS.themesChanged, load);
  }, []);
}
