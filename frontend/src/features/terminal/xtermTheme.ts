import type { ITheme } from '@xterm/xterm';
import type { ISearchOptions } from '@xterm/addon-search';
import { composite } from '../../theme/color';
import type { TokenMap } from '../../theme/tokens';

export function buildXtermTheme(tokens: TokenMap): ITheme {
  const background = tokens['terminal.background'];
  return {
    background,
    foreground: tokens['terminal.foreground'],
    cursor: tokens['terminalCursor.foreground'],
    cursorAccent: background,
    selectionBackground: tokens['terminal.selectionBackground'],
    black: tokens['terminal.ansiBlack'],
    red: tokens['terminal.ansiRed'],
    green: tokens['terminal.ansiGreen'],
    yellow: tokens['terminal.ansiYellow'],
    blue: tokens['terminal.ansiBlue'],
    magenta: tokens['terminal.ansiMagenta'],
    cyan: tokens['terminal.ansiCyan'],
    white: tokens['terminal.ansiWhite'],
    brightBlack: tokens['terminal.ansiBrightBlack'],
    brightRed: tokens['terminal.ansiBrightRed'],
    brightGreen: tokens['terminal.ansiBrightGreen'],
    brightYellow: tokens['terminal.ansiBrightYellow'],
    brightBlue: tokens['terminal.ansiBrightBlue'],
    brightMagenta: tokens['terminal.ansiBrightMagenta'],
    brightCyan: tokens['terminal.ansiBrightCyan'],
    brightWhite: tokens['terminal.ansiBrightWhite'],
  };
}

/** The search addon takes opaque `#rrggbb` only, so translucent tokens are flattened over the background. */
export type SearchDecorations = NonNullable<ISearchOptions['decorations']>;

export function buildSearchDecorations(tokens: TokenMap): SearchDecorations {
  const background = tokens['terminal.background'];
  const solid = (color: string) => composite(color, background);
  const match = solid(tokens['terminal.findMatchHighlightBackground']);
  const active = solid(tokens['terminal.findMatchBackground']);
  const border = solid(tokens.focusBorder);
  return {
    matchBackground: match,
    matchOverviewRuler: match,
    activeMatchBackground: active,
    activeMatchBorder: border,
    activeMatchColorOverviewRuler: border,
  };
}
