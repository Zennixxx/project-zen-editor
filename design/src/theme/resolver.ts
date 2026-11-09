import { deriveAccent } from './accent';
import { buildRamp, type Ramp } from './ramp';
import { SYNTAX_CATEGORIES, THEME_NAME, type SyntaxCustomizations, type TokenOverrides } from './settings';
import { buildTextMateTheme, CATEGORY_SCOPES, type TextMateRule, type ZenTextMateTheme } from './shikiTheme';
import { buildSyntax, type SyntaxColors } from './syntax';
import { buildTokens, type TokenMap } from './tokens';

export interface ThemeInput {
  accent: string;
  colors?: TokenOverrides;
  syntax?: SyntaxCustomizations;
}

export interface ResolvedTheme {
  accent: string;
  ramp: Ramp;
  tokens: TokenMap;
  syntax: SyntaxColors;
  textMate: ZenTextMateTheme;
}

function applySyntaxCustomizations(base: SyntaxColors, custom: SyntaxCustomizations | undefined): { syntax: SyntaxColors; rules: TextMateRule[] } {
  const syntax = { ...base };
  const rules: TextMateRule[] = [];
  for (const [category, style] of Object.entries(custom?.categories ?? {})) {
    const key = category as keyof typeof SYNTAX_CATEGORIES;
    if (style.foreground) syntax[SYNTAX_CATEGORIES[key]] = style.foreground;
    if (style.fontStyle !== undefined) rules.push({ scope: [...CATEGORY_SCOPES[key]], settings: { fontStyle: style.fontStyle } });
  }
  rules.push(...(custom?.rules ?? []));
  return { syntax, rules };
}

let last: { key: string; theme: ResolvedTheme } | null = null;

/** Zen Dark base tokens (Graphite ramp) → accent derivation → user and workspace customizations. */
export function resolveTheme({ accent, colors, syntax: customSyntax }: ThemeInput): ResolvedTheme {
  const key = JSON.stringify([accent, colors, customSyntax]);
  if (last?.key === key) return last.theme;

  const ramp = buildRamp();
  const accentColors = deriveAccent(accent);
  const tokens: TokenMap = { ...buildTokens(ramp, accentColors), ...colors };
  const { syntax, rules } = applySyntaxCustomizations(buildSyntax(ramp, accentColors), customSyntax);
  const theme: ResolvedTheme = {
    accent,
    ramp,
    tokens,
    syntax,
    textMate: buildTextMateTheme('zen-dark', tokens, syntax, rules),
  };
  last = { key, theme };
  return theme;
}

/** Resolved theme as a VS Code style theme JSON, with the syntax colors alongside. */
export function exportThemeJson(theme: ResolvedTheme): string {
  return `${JSON.stringify(
    { name: THEME_NAME, type: 'dark', accent: theme.accent, colors: theme.tokens, syntax: theme.syntax, tokenColors: theme.textMate.tokenColors },
    null,
    2,
  )}\n`;
}
