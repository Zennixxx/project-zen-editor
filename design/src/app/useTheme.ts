import { useLayoutEffect } from 'react';
import { resolveTheme, type ResolvedTheme } from '../theme/resolver';
import { buildRootCss } from '../theme/rootCss';
import { useThemeSettings } from './store';

export function useResolvedTheme(): ResolvedTheme {
  return resolveTheme(useThemeSettings());
}

/** Writes all theme and typography variables into one `<style>` element. */
export function useThemeStyle(): void {
  const theme = useResolvedTheme();
  const { ligatures, uiSize, codeSize } = useThemeSettings();

  useLayoutEffect(() => {
    let el = document.getElementById('zen-theme');
    if (!el) {
      el = document.createElement('style');
      el.id = 'zen-theme';
      document.head.append(el);
    }
    el.textContent = buildRootCss({ theme, ligatures, uiSize, codeSize });
  }, [theme, ligatures, uiSize, codeSize]);
}
