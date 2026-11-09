import { useLayoutEffect, useMemo } from 'react';
import { useThemeSettings } from '../store/settings';
import { resolveTheme, type ResolvedTheme } from '../theme/resolver';
import { buildRootCss } from '../theme/rootCss';

export function useResolvedTheme(): ResolvedTheme {
  const settings = useThemeSettings();
  const key = JSON.stringify([settings.accent, settings.colors, settings.syntax]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the serialized key tracks the parsed settings by value
  return useMemo(() => resolveTheme(settings), [key]);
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
