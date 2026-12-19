import { applyEdits, modify, parse, printParseErrorCode, type ParseError } from 'jsonc-parser';
import { DEFAULT_ACCENT } from './accent';
import { normalizeColor } from './color';
import type { TextMateRule } from './shikiTheme';
import type { SyntaxColors } from './syntax';
import { TOKEN_IDS, type TokenId } from './tokenIds';

export const THEME_NAME = 'Zen Dark';

export const SETTING = {
  theme: 'workbench.colorTheme',
  accent: 'workbench.accentColor',
  uiSize: 'window.uiFontSize',
  codeSize: 'editor.fontSize',
  ligatures: 'editor.fontLigatures',
  colors: 'workbench.colorCustomizations',
  tokenColors: 'editor.tokenColorCustomizations',
} as const;

export const DEFAULT_UI_SIZE = 13;
export const DEFAULT_CODE_SIZE = 14;
export const UI_SIZES = [12, 13, 14];
export const CODE_SIZES = [13, 14, 15, 16];

export type SettingsScope = 'user' | 'workspace';
export type SettingsSources = Record<SettingsScope, string>;
export type TokenOverrides = Partial<Record<TokenId, string>>;

export const SYNTAX_CATEGORIES = {
  comments: 'comment',
  strings: 'string',
  keywords: 'keyword',
  numbers: 'number',
  types: 'type',
  functions: 'function',
  variables: 'variable',
} as const satisfies Record<string, keyof SyntaxColors>;

type SyntaxCategory = keyof typeof SYNTAX_CATEGORIES;

export interface CategoryStyle {
  foreground?: string;
  fontStyle?: string;
}

export interface SyntaxCustomizations {
  categories: Partial<Record<SyntaxCategory, CategoryStyle>>;
  rules: TextMateRule[];
}

export interface SettingsDiagnostic {
  scope: SettingsScope;
  message: string;
  /** 1-based line, known for JSON syntax errors. */
  line?: number;
}

export interface ThemeSettings {
  themeName: string;
  accent: string;
  ligatures: boolean;
  uiSize: number;
  codeSize: number;
  colors: TokenOverrides;
  syntax: SyntaxCustomizations;
  diagnostics: SettingsDiagnostic[];
}

interface DefaultValues {
  accent: string;
  uiSize: number;
  codeSize: number;
  ligatures: boolean;
}

export function defaultUserSettings(values: Partial<DefaultValues> = {}): string {
  return `${JSON.stringify(
    {
      [SETTING.theme]: THEME_NAME,
      [SETTING.accent]: values.accent ?? DEFAULT_ACCENT,
      [SETTING.uiSize]: values.uiSize ?? DEFAULT_UI_SIZE,
      [SETTING.codeSize]: values.codeSize ?? DEFAULT_CODE_SIZE,
      [SETTING.ligatures]: values.ligatures ?? true,
      [SETTING.colors]: {},
      [SETTING.tokenColors]: {},
    },
    null,
    2,
  )}\n`;
}

export const DEFAULT_WORKSPACE_SETTINGS = '{\n}\n';

const TOKEN_SET: ReadonlySet<string> = new Set(TOKEN_IDS);
const THEME_BLOCK = /^\[.*\]$/;
const FONT_STYLE = /^(?:(?:italic|bold|underline|strikethrough)(?: |$))*$/;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function lineAt(text: string, offset: number): number {
  return text.slice(0, offset).split('\n').length;
}

/** Tolerant JSONC parse: syntax errors become diagnostics and whatever could be read still applies. */
function parseSource(text: string, scope: SettingsScope, diagnostics: SettingsDiagnostic[]): Json {
  const errors: ParseError[] = [];
  const value: unknown = parse(text, errors, { allowTrailingComma: true });
  for (const error of errors) {
    diagnostics.push({ scope, line: lineAt(text, error.offset), message: `JSON syntax: ${printParseErrorCode(error.error)}` });
  }
  return isObject(value) ? value : {};
}

/** Global keys overlaid with the `[Zen Dark]` block; blocks for other themes are skipped. */
function flattenThemeBlocks(value: Json): Json {
  const global = Object.fromEntries(Object.entries(value).filter(([key]) => !THEME_BLOCK.test(key)));
  const block = value[`[${THEME_NAME}]`];
  return isObject(block) ? { ...global, ...block } : global;
}

function readColors(value: unknown, scope: SettingsScope, diagnostics: SettingsDiagnostic[]): TokenOverrides {
  if (value === undefined) return {};
  if (!isObject(value)) {
    diagnostics.push({ scope, message: `${SETTING.colors} must be an object` });
    return {};
  }
  const out: TokenOverrides = {};
  for (const [key, raw] of Object.entries(flattenThemeBlocks(value))) {
    if (!TOKEN_SET.has(key)) {
      diagnostics.push({ scope, message: `Unknown color token "${key}"` });
      continue;
    }
    const color = typeof raw === 'string' ? normalizeColor(raw) : null;
    if (color) out[key as TokenId] = color;
    else diagnostics.push({ scope, message: `Invalid color for "${key}": ${JSON.stringify(raw)}` });
  }
  return out;
}

function readStyle(value: unknown, label: string, scope: SettingsScope, diagnostics: SettingsDiagnostic[]): CategoryStyle | null {
  const invalid = () => {
    diagnostics.push({ scope, message: `Invalid token color for ${label}: ${JSON.stringify(value)}` });
    return null;
  };
  const raw = typeof value === 'string' ? { foreground: value } : value;
  if (!isObject(raw)) return invalid();

  const style: CategoryStyle = {};
  if (raw.foreground !== undefined) {
    const color = typeof raw.foreground === 'string' ? normalizeColor(raw.foreground) : null;
    if (!color) return invalid();
    style.foreground = color;
  }
  if (raw.fontStyle !== undefined) {
    if (typeof raw.fontStyle !== 'string' || !FONT_STYLE.test(raw.fontStyle)) return invalid();
    style.fontStyle = raw.fontStyle;
  }
  return style.foreground === undefined && style.fontStyle === undefined ? invalid() : style;
}

function readRule(value: unknown, index: number, scope: SettingsScope, diagnostics: SettingsDiagnostic[]): TextMateRule | null {
  const label = `textMateRules[${index}]`;
  if (!isObject(value)) {
    diagnostics.push({ scope, message: `${label} must be an object` });
    return null;
  }
  const scopes = (Array.isArray(value.scope) ? value.scope : typeof value.scope === 'string' ? value.scope.split(',') : [])
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim())
    .filter(Boolean);
  if (scopes.length === 0) {
    diagnostics.push({ scope, message: `${label} needs a scope` });
    return null;
  }
  const settings = readStyle(value.settings, label, scope, diagnostics);
  return settings && { scope: scopes, settings };
}

function readSyntax(value: unknown, scope: SettingsScope, diagnostics: SettingsDiagnostic[]): SyntaxCustomizations {
  const out: SyntaxCustomizations = { categories: {}, rules: [] };
  if (value === undefined) return out;
  if (!isObject(value)) {
    diagnostics.push({ scope, message: `${SETTING.tokenColors} must be an object` });
    return out;
  }
  for (const [key, raw] of Object.entries(flattenThemeBlocks(value))) {
    if (key === 'textMateRules') {
      if (!Array.isArray(raw)) {
        diagnostics.push({ scope, message: 'textMateRules must be an array' });
        continue;
      }
      out.rules = raw.flatMap((rule, i) => readRule(rule, i, scope, diagnostics) ?? []);
    } else if (key in SYNTAX_CATEGORIES) {
      const style = readStyle(raw, key, scope, diagnostics);
      if (style) out.categories[key as SyntaxCategory] = style;
    } else {
      diagnostics.push({ scope, message: `Unknown key "${key}" in ${SETTING.tokenColors}` });
    }
  }
  return out;
}

function readSize(value: unknown, key: string, allowed: number[], scope: SettingsScope, diagnostics: SettingsDiagnostic[]): number | null {
  if (value === undefined) return null;
  if (typeof value === 'number' && allowed.includes(value)) return value;
  diagnostics.push({ scope, message: `${key} must be one of ${allowed.join(', ')}` });
  return null;
}

function applySource(out: ThemeSettings, text: string, scope: SettingsScope): void {
  const diagnostics = out.diagnostics;
  const json = parseSource(text, scope, diagnostics);

  const theme = json[SETTING.theme];
  if (typeof theme === 'string' && theme.trim().length > 0) {
    out.themeName = theme.trim();
  } else if (theme !== undefined) {
    diagnostics.push({ scope, message: `${SETTING.theme} must be a non-empty string` });
  }

  const accent = json[SETTING.accent];
  if (accent !== undefined) {
    const color = typeof accent === 'string' ? normalizeColor(accent) : null;
    // The accent drives opaque surfaces, so any alpha is dropped.
    if (color) out.accent = color.slice(0, 7);
    else diagnostics.push({ scope, message: `Invalid color for ${SETTING.accent}: ${JSON.stringify(accent)}` });
  }

  out.uiSize = readSize(json[SETTING.uiSize], SETTING.uiSize, UI_SIZES, scope, diagnostics) ?? out.uiSize;
  out.codeSize = readSize(json[SETTING.codeSize], SETTING.codeSize, CODE_SIZES, scope, diagnostics) ?? out.codeSize;

  const ligatures = json[SETTING.ligatures];
  if (typeof ligatures === 'boolean') out.ligatures = ligatures;
  else if (ligatures !== undefined) diagnostics.push({ scope, message: `${SETTING.ligatures} must be true or false` });

  Object.assign(out.colors, readColors(json[SETTING.colors], scope, diagnostics));
  const syntax = readSyntax(json[SETTING.tokenColors], scope, diagnostics);
  Object.assign(out.syntax.categories, syntax.categories);
  out.syntax.rules.push(...syntax.rules);
}

let last: { sources: SettingsSources; settings: ThemeSettings } | null = null;

/** User settings, then workspace settings. Invalid values are skipped with a diagnostic; the rest still applies. */
export function readSettings(sources: SettingsSources): ThemeSettings {
  if (last?.sources.user === sources.user && last.sources.workspace === sources.workspace) return last.settings;

  const settings: ThemeSettings = {
    themeName: THEME_NAME,
    accent: DEFAULT_ACCENT,
    uiSize: DEFAULT_UI_SIZE,
    codeSize: DEFAULT_CODE_SIZE,
    ligatures: true,
    colors: {},
    syntax: { categories: {}, rules: [] },
    diagnostics: [],
  };
  applySource(settings, sources.user, 'user');
  applySource(settings, sources.workspace, 'workspace');
  last = { sources, settings };
  return settings;
}

/** Writes one value into the JSONC text, keeping comments and formatting. `undefined` removes the key. */
export function updateSettingsText(text: string, path: string[], value: unknown): string {
  return applyEdits(text, modify(text, path, value, { formattingOptions: { insertSpaces: true, tabSize: 2 } }));
}
