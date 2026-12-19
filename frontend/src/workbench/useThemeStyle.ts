import { useLayoutEffect, useMemo } from 'react';
import { useThemeSettings } from '../store/settings';
import { useThemes } from '../store/themes';
import { resolveTheme, type ResolvedTheme } from '../theme/resolver';
import { buildRootCss } from '../theme/rootCss';

export function useResolvedTheme(): ResolvedTheme {
  const settings = useThemeSettings();
  const imported = useThemes((state) => state.getActiveParsedTheme(settings.themeName));
  const key = JSON.stringify([settings.themeName, settings.accent, settings.colors, settings.syntax, imported?.name, imported?.type]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the serialized key tracks the parsed settings and active imported theme by value
  return useMemo(() => resolveTheme({ ...settings, imported }), [key]);
}

/** Writes all theme and typography variables into one `<style>` element. */
export function useThemeStyle(): void {
  const theme = useResolvedTheme();
  const { ligatures, uiSize, codeSize } = useThemeSettings();

  useLayoutEffect(() => {
    let element = document.getElementById('zen-theme');
    if (!element) {
      element = document.createElement('style');
      element.id = 'zen-theme';
      document.head.append(element);
    }
    element.textContent = buildRootCss({ theme, ligatures, uiSize, codeSize });
  }, [theme, ligatures, uiSize, codeSize]);
}
