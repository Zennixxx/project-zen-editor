import { DEFAULT_ACCENT, deriveAccent } from './accent';
import { buildRamp, type Ramp } from './ramp';
import { SYNTAX_CATEGORIES, THEME_NAME, type SyntaxCustomizations, type TokenOverrides } from './settings';
import { buildTextMateTheme, CATEGORY_SCOPES, type TextMateRule, type ZenTextMateTheme } from './shikiTheme';
import { buildSyntax, type SyntaxColors } from './syntax';
import { buildTokens, type TokenMap } from './tokens';
import type { ParsedVscodeTheme } from './vscodeTheme';

export interface ThemeInput {
  accent: string;
  themeName?: string;
  imported?: ParsedVscodeTheme;
  colors?: TokenOverrides;
  syntax?: SyntaxCustomizations;
}

export interface ResolvedTheme {
  name: string;
  type: 'dark' | 'light';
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

/** Zen Dark base tokens (Graphite ramp) → imported theme tokens/syntax → accent derivation → user and workspace customizations. */
export function resolveTheme({ accent, themeName, imported, colors, syntax: customSyntax }: ThemeInput): ResolvedTheme {
  const key = JSON.stringify([accent, themeName, imported, colors, customSyntax]);
  if (last?.key === key) return last.theme;

  const ramp = buildRamp();
  const effectiveAccent = accent || imported?.accent || DEFAULT_ACCENT;
  const accentColors = deriveAccent(effectiveAccent);
  const baseTokens = buildTokens(ramp, accentColors);
  const tokens: TokenMap = { ...baseTokens, ...imported?.colors, ...colors };
  const { syntax, rules } = applySyntaxCustomizations(buildSyntax(ramp, accentColors), customSyntax);
  const combinedRules = [...(imported?.tokenColors ?? []), ...rules];
  const type = imported?.type ?? 'dark';
  const name = imported?.name ?? themeName ?? THEME_NAME;

  const theme: ResolvedTheme = {
    name,
    type,
    accent: effectiveAccent,
    ramp,
    tokens,
    syntax,
    textMate: buildTextMateTheme(name.toLowerCase().replace(/\s+/g, '-'), tokens, syntax, combinedRules),
  };
  last = { key, theme };
  return theme;
}

/** Resolved theme as a VS Code style theme JSON, with the syntax colors alongside. */
export function exportThemeJson(theme: ResolvedTheme): string {
  return `${JSON.stringify({ name: theme.name || THEME_NAME, type: theme.type, accent: theme.accent, colors: theme.tokens, syntax: theme.syntax, tokenColors: theme.textMate.tokenColors }, null, 2)}\n`;
}
