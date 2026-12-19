import { parse, type ParseError } from 'jsonc-parser';
import { DEFAULT_ACCENT } from './accent';
import { normalizeColor } from './color';
import type { TextMateRule } from './shikiTheme';
import { TOKEN_IDS, type TokenId } from './tokenIds';

export interface ParsedVscodeTheme {
  name: string;
  type: 'dark' | 'light';
  accent: string;
  colors: Partial<Record<TokenId, string>>;
  tokenColors: TextMateRule[];
}

const TOKEN_SET: ReadonlySet<string> = new Set(TOKEN_IDS);

function isObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function parseTokenColors(rawTokenColors: unknown): TextMateRule[] {
  if (!Array.isArray(rawTokenColors)) return [];
  const rules: TextMateRule[] = [];

  for (const item of rawTokenColors) {
    if (!isObject(item)) continue;
    const rawScope = item.scope;
    const scopes: string[] = (Array.isArray(rawScope) ? rawScope : typeof rawScope === 'string' ? rawScope.split(',') : [])
      .filter((s): s is string => typeof s === 'string')
      .map((s) => s.trim())
      .filter(Boolean);

    if (scopes.length === 0) continue;

    const rawSettings = item.settings;
    if (!isObject(rawSettings)) continue;

    const settings: { foreground?: string; fontStyle?: string } = {};
    if (typeof rawSettings.foreground === 'string') {
      const color = normalizeColor(rawSettings.foreground);
      if (color) settings.foreground = color;
    }
    if (typeof rawSettings.fontStyle === 'string') {
      settings.fontStyle = rawSettings.fontStyle;
    }

    if (settings.foreground !== undefined || settings.fontStyle !== undefined) {
      rules.push({ scope: scopes, settings });
    }
  }

  return rules;
}

function deriveZenTokens(colors: Partial<Record<TokenId, string>>, type: 'dark' | 'light'): Partial<Record<TokenId, string>> {
  const derived = { ...colors };
  const editorBg = colors['editor.background'];
  const sideBarBg = colors['sideBar.background'];
  const fg = colors['foreground'] ?? (type === 'dark' ? '#cccccc' : '#333333');
  const descFg = colors['descriptionForeground'] ?? (type === 'dark' ? '#888888' : '#777777');
  const errFg = colors['errorForeground'] ?? colors['editorError.foreground'] ?? '#e06c75';
  const warnFg = colors['editorWarning.foreground'] ?? '#e5c07b';
  const border = colors['panel.border'] ?? colors['sideBar.border'] ?? colors['editorGroup.border'] ?? (type === 'dark' ? '#333333' : '#e0e0e0');
  const hoverBg = colors['list.hoverBackground'] ?? (type === 'dark' ? '#2c313a' : '#f0f0f0');

  if (!derived['zen.canvas.background']) {
    derived['zen.canvas.background'] = sideBarBg ?? editorBg ?? (type === 'dark' ? '#1e1e1e' : '#f8f8f8');
  }
  if (!derived['zen.success.foreground']) {
    derived['zen.success.foreground'] = colors['gitDecoration.addedResourceForeground'] ?? colors['terminal.ansiGreen'] ?? '#98c379';
  }
  if (!derived['zen.danger.background']) {
    derived['zen.danger.background'] = errFg;
  }
  if (!derived['zen.danger.foreground']) {
    derived['zen.danger.foreground'] = '#ffffff';
  }
  if (!derived['zen.danger.hoverBackground']) {
    derived['zen.danger.hoverBackground'] = errFg;
  }
  if (!derived['zen.chip.background']) {
    derived['zen.chip.background'] = hoverBg;
  }
  if (!derived['zen.chip.foreground']) {
    derived['zen.chip.foreground'] = fg;
  }
  if (!derived['zen.chat.userBackground']) {
    derived['zen.chat.userBackground'] = hoverBg;
  }
  if (!derived['zen.chat.userForeground']) {
    derived['zen.chat.userForeground'] = fg;
  }
  if (!derived['zen.chat.agentForeground']) {
    derived['zen.chat.agentForeground'] = fg;
  }
  if (!derived['zen.chat.codeBackground']) {
    derived['zen.chat.codeBackground'] = editorBg ?? (type === 'dark' ? '#1e1e1e' : '#ffffff');
  }
  if (!derived['zen.chat.codeBorder']) {
    derived['zen.chat.codeBorder'] = border;
  }
  if (!derived['zen.chat.toolForeground']) {
    derived['zen.chat.toolForeground'] = descFg;
  }
  if (!derived['zen.chat.toolNameForeground']) {
    derived['zen.chat.toolNameForeground'] = fg;
  }
  if (!derived['zen.chat.toolBorder']) {
    derived['zen.chat.toolBorder'] = border;
  }
  if (!derived['zen.chat.toolErrorBorder']) {
    derived['zen.chat.toolErrorBorder'] = errFg;
  }
  if (!derived['zen.chat.thoughtForeground']) {
    derived['zen.chat.thoughtForeground'] = descFg;
  }
  if (!derived['zen.chat.thoughtBorder']) {
    derived['zen.chat.thoughtBorder'] = border;
  }
  if (!derived['zen.debug.breakpointForeground']) {
    derived['zen.debug.breakpointForeground'] = errFg;
  }
  if (!derived['zen.debug.breakpointDisabledForeground']) {
    derived['zen.debug.breakpointDisabledForeground'] = colors['disabledForeground'] ?? descFg;
  }
  if (!derived['zen.debug.breakpointGlyphForeground']) {
    derived['zen.debug.breakpointGlyphForeground'] = editorBg ?? '#1e1e1e';
  }
  if (!derived['zen.debug.pausedForeground']) {
    derived['zen.debug.pausedForeground'] = warnFg;
  }
  if (!derived['zen.debug.pausedLineBackground']) {
    derived['zen.debug.pausedLineBackground'] = `${warnFg.slice(0, 7)}26`;
  }
  if (!derived['zen.debug.continueForeground']) {
    derived['zen.debug.continueForeground'] = derived['zen.success.foreground'] ?? '#98c379';
  }
  if (!derived['zen.debug.stopForeground']) {
    derived['zen.debug.stopForeground'] = errFg;
  }
  if (!derived['zen.debug.variableNameForeground']) {
    derived['zen.debug.variableNameForeground'] = colors['textLink.foreground'] ?? fg;
  }
  if (!derived['zen.debug.consoleOutputForeground']) {
    derived['zen.debug.consoleOutputForeground'] = colors['textLink.foreground'] ?? fg;
  }
  if (!derived['zen.debug.consoleErrorForeground']) {
    derived['zen.debug.consoleErrorForeground'] = errFg;
  }

  return derived;
}

/** Parses a VS Code theme JSON/JSONC text. */
export function parseVscodeTheme(raw: string, fallbackName = 'Imported Theme'): ParsedVscodeTheme {
  const errors: ParseError[] = [];
  const json: unknown = parse(raw, errors, { allowTrailingComma: true });
  if (!isObject(json)) {
    return {
      name: fallbackName,
      type: 'dark',
      accent: DEFAULT_ACCENT,
      colors: {},
      tokenColors: [],
    };
  }

  const name = typeof json.name === 'string' && json.name.trim() ? json.name.trim() : fallbackName;
  const type: 'dark' | 'light' = json.type === 'light' ? 'light' : 'dark';

  const rawColors = isObject(json.colors) ? json.colors : {};
  const extractedColors: Partial<Record<TokenId, string>> = {};

  for (const [key, value] of Object.entries(rawColors)) {
    if (typeof value === 'string' && TOKEN_SET.has(key)) {
      const normalized = normalizeColor(value);
      if (normalized) {
        extractedColors[key as TokenId] = normalized;
      }
    }
  }

  const colors = deriveZenTokens(extractedColors, type);

  // Derive accent from focusBorder, button.background, activityBar.activeBorder, etc.
  const candidateAccent =
    colors['focusBorder'] ??
    colors['button.background'] ??
    colors['activityBar.activeBorder'] ??
    colors['tab.activeBorderTop'] ??
    colors['badge.background'] ??
    colors['progressBar.background'];

  const accent = candidateAccent ? candidateAccent.slice(0, 7) : DEFAULT_ACCENT;

  const tokenColors = parseTokenColors(json.tokenColors);

  return {
    name,
    type,
    accent,
    colors,
    tokenColors,
  };
}
