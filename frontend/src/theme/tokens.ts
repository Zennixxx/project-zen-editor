import type { AccentColors } from './accent';
import { hex, withAlpha } from './color';
import type { Ramp } from './ramp';
import type { TokenId } from './tokenIds';

export type TokenMap = Record<TokenId, string>;

export interface SemanticColors {
  error: string;
  warning: string;
  info: string;
  success: string;
  added: string;
  modified: string;
  deleted: string;
  untracked: string;
  conflict: string;
}

export const SEMANTIC: SemanticColors = {
  error: hex(0.68, 0.19, 25),
  warning: hex(0.8, 0.15, 85),
  info: hex(0.72, 0.12, 245),
  success: hex(0.75, 0.15, 150),
  added: hex(0.76, 0.12, 150),
  modified: hex(0.8, 0.1, 85),
  deleted: hex(0.64, 0.16, 28),
  untracked: hex(0.78, 0.13, 160),
  conflict: hex(0.7, 0.17, 20),
};

const ANSI = {
  black: hex(0.3, 0.006, 265),
  red: hex(0.7, 0.17, 25),
  green: hex(0.76, 0.14, 150),
  yellow: hex(0.82, 0.13, 90),
  blue: hex(0.72, 0.12, 250),
  magenta: hex(0.74, 0.14, 320),
  cyan: hex(0.78, 0.1, 200),
  brightRed: hex(0.78, 0.15, 25),
  brightGreen: hex(0.84, 0.14, 150),
  brightYellow: hex(0.9, 0.13, 95),
  brightBlue: hex(0.8, 0.11, 250),
  brightMagenta: hex(0.82, 0.12, 320),
  brightCyan: hex(0.86, 0.09, 200),
  brightWhite: hex(0.96, 0.002, 265),
};

const DANGER = hex(0.52, 0.19, 25);
const DANGER_HOVER = hex(0.57, 0.19, 25);

/** Zen Dark base tokens: neutral ramp plus accent-derived colors. */
export function buildTokens(r: Ramp, a: AccentColors): TokenMap {
  const s = SEMANTIC;
  return {
    foreground: r.fg,
    descriptionForeground: r.fgMuted,
    disabledForeground: r.fgDisabled,
    errorForeground: s.error,
    focusBorder: a.base,
    'widget.shadow': '#00000073',
    'zen.canvas.background': r.canvas,
    'zen.success.foreground': s.success,

    'titleBar.activeBackground': r.dim,
    'titleBar.activeForeground': r.fgSubtle,
    'titleBar.border': r.border,

    'activityBar.background': r.dim,
    'activityBar.foreground': r.fg,
    'activityBar.inactiveForeground': r.fgMuted,
    'activityBar.activeBorder': a.base,
    'activityBar.border': r.border,

    'sideBar.background': r.dim,
    'sideBar.foreground': r.fgSubtle,
    'sideBar.border': r.border,
    'sideBarTitle.foreground': r.fgSubtle,
    'sideBarSectionHeader.background': r.dim,
    'sideBarSectionHeader.foreground': r.fg,
    'sideBarSectionHeader.border': r.border,

    'list.hoverBackground': r.raised,
    'list.hoverForeground': r.fg,
    'list.activeSelectionBackground': a.listSelection,
    'list.activeSelectionForeground': r.fg,
    'list.inactiveSelectionBackground': r.hover,
    'list.highlightForeground': a.link,

    'editorGroupHeader.tabsBackground': r.dim,
    'editorGroup.border': r.border,
    'tab.activeBackground': r.surface,
    'tab.activeForeground': r.fg,
    'tab.inactiveBackground': r.dim,
    'tab.inactiveForeground': r.fgMuted,
    'tab.hoverBackground': r.raised,
    'tab.border': r.border,
    'tab.activeBorderTop': a.base,

    'editor.background': r.surface,
    'editor.foreground': r.fg,
    'editor.lineHighlightBackground': r.raised,
    'editor.selectionBackground': a.textSelection,
    'editor.inactiveSelectionBackground': a.inactiveTextSelection,
    'editorLineNumber.foreground': r.fgDisabled,
    'editorLineNumber.activeForeground': r.fgSubtle,
    'editorCursor.foreground': a.base,
    'editorIndentGuide.background1': r.border,
    'editorIndentGuide.activeBackground1': r.borderStrong,
    'editorWhitespace.foreground': r.border,
    'editorWidget.background': r.raised,
    'editorWidget.border': r.borderStrong,

    'panel.background': r.surface,
    'panel.border': r.border,
    'panelTitle.activeForeground': r.fg,
    'panelTitle.inactiveForeground': r.fgMuted,
    'panelTitle.activeBorder': a.base,

    'statusBar.background': r.dim,
    'statusBar.foreground': r.fgSubtle,
    'statusBar.border': r.border,
    'statusBarItem.hoverBackground': r.raised,

    'input.background': r.canvas,
    'input.foreground': r.fg,
    'input.border': r.borderStrong,
    'input.placeholderForeground': r.fgMuted,

    'button.background': a.base,
    'button.foreground': a.foreground,
    'button.hoverBackground': a.hover,
    'button.secondaryBackground': r.hover,
    'button.secondaryForeground': r.fg,
    'button.secondaryHoverBackground': r.borderStrong,

    'dropdown.background': r.raised,
    'dropdown.foreground': r.fg,
    'dropdown.border': r.borderStrong,

    'inputOption.activeBackground': a.listSelection,
    'inputOption.activeForeground': r.fg,
    'inputOption.activeBorder': a.base,
    'inputValidation.errorBackground': withAlpha(s.error, 0.12),
    'inputValidation.errorBorder': s.error,

    'keybindingLabel.background': r.hover,
    'keybindingLabel.foreground': r.fgSubtle,
    'keybindingLabel.border': r.borderStrong,

    'sash.hoverBorder': a.base,

    'zen.danger.background': DANGER,
    'zen.danger.foreground': '#ffffff',
    'zen.danger.hoverBackground': DANGER_HOVER,
    'zen.chip.background': r.hover,
    'zen.chip.foreground': r.fg,

    'checkbox.background': r.raised,
    'checkbox.border': r.borderStrong,
    'checkbox.selectBackground': a.base,
    'checkbox.foreground': a.foreground,

    'badge.background': a.base,
    'badge.foreground': a.foreground,
    'progressBar.background': a.base,
    'textLink.foreground': a.link,
    'textLink.activeForeground': a.linkActive,

    'menu.background': r.raised,
    'menu.foreground': r.fg,
    'menu.border': r.borderStrong,
    'menu.selectionBackground': a.listSelection,
    'menu.selectionForeground': r.fg,
    'menu.separatorBackground': r.borderStrong,

    'notifications.background': r.raised,
    'notifications.foreground': r.fg,
    'notifications.border': r.borderStrong,

    'scrollbarSlider.background': withAlpha(r.fgMuted, 0.25),
    'scrollbarSlider.hoverBackground': withAlpha(r.fgMuted, 0.4),
    'scrollbarSlider.activeBackground': withAlpha(r.fgMuted, 0.55),

    'editorError.foreground': s.error,
    'editorWarning.foreground': s.warning,
    'editorInfo.foreground': s.info,

    'gitDecoration.addedResourceForeground': s.added,
    'gitDecoration.modifiedResourceForeground': s.modified,
    'gitDecoration.deletedResourceForeground': s.deleted,
    'gitDecoration.untrackedResourceForeground': s.untracked,
    'gitDecoration.ignoredResourceForeground': r.fgDisabled,
    'gitDecoration.conflictingResourceForeground': s.conflict,

    'diffEditor.insertedLineBackground': withAlpha(s.success, 0.12),
    'diffEditor.removedLineBackground': withAlpha(s.error, 0.12),
    'diffEditor.insertedTextBackground': withAlpha(s.success, 0.25),
    'diffEditor.removedTextBackground': withAlpha(s.error, 0.25),
    'diffEditor.border': r.borderStrong,
    'diffEditor.diagonalFill': r.border,
    'editorGutter.addedBackground': s.added,
    'editorGutter.modifiedBackground': s.modified,
    'editorGutter.deletedBackground': s.deleted,

    'editor.findMatchBackground': a.textSelection,
    'editor.findMatchHighlightBackground': a.inactiveTextSelection,
    'editorSuggestWidget.background': r.raised,
    'editorSuggestWidget.border': r.borderStrong,
    'editorSuggestWidget.foreground': r.fg,
    'editorSuggestWidget.selectedBackground': a.listSelection,
    'editorSuggestWidget.selectedForeground': r.fg,
    'editorHoverWidget.background': r.raised,
    'editorHoverWidget.border': r.borderStrong,
    'editorHoverWidget.foreground': r.fg,
    'editorHoverWidget.highlightForeground': a.link,

    'symbolIcon.classForeground': s.warning,
    'symbolIcon.functionForeground': a.link,
    'symbolIcon.methodForeground': a.link,
    'symbolIcon.propertyForeground': s.info,
    'symbolIcon.fieldForeground': s.info,
    'symbolIcon.variableForeground': s.info,
    'symbolIcon.constantForeground': s.success,

    'terminal.background': r.surface,
    'terminal.foreground': r.fg,
    'terminal.selectionBackground': a.textSelection,
    'terminal.findMatchBackground': a.inactiveTextSelection,
    'terminal.findMatchHighlightBackground': a.inactiveTextSelection,
    'terminalCursor.foreground': a.base,
    'terminal.ansiBlack': ANSI.black,
    'terminal.ansiRed': ANSI.red,
    'terminal.ansiGreen': ANSI.green,
    'terminal.ansiYellow': ANSI.yellow,
    'terminal.ansiBlue': ANSI.blue,
    'terminal.ansiMagenta': ANSI.magenta,
    'terminal.ansiCyan': ANSI.cyan,
    'terminal.ansiWhite': r.fgSubtle,
    'terminal.ansiBrightBlack': r.fgMuted,
    'terminal.ansiBrightRed': ANSI.brightRed,
    'terminal.ansiBrightGreen': ANSI.brightGreen,
    'terminal.ansiBrightYellow': ANSI.brightYellow,
    'terminal.ansiBrightBlue': ANSI.brightBlue,
    'terminal.ansiBrightMagenta': ANSI.brightMagenta,
    'terminal.ansiBrightCyan': ANSI.brightCyan,
    'terminal.ansiBrightWhite': ANSI.brightWhite,

    'zen.chat.userBackground': r.hover,
    'zen.chat.userForeground': r.fg,
    'zen.chat.agentForeground': r.fg,
    'zen.chat.codeBackground': r.canvas,
    'zen.chat.codeBorder': r.borderStrong,
    'zen.chat.toolForeground': r.fgMuted,
    'zen.chat.toolNameForeground': r.fg,
    'zen.chat.toolBorder': r.borderStrong,
    'zen.chat.toolErrorBorder': s.error,
    'zen.chat.thoughtForeground': r.fgMuted,
    'zen.chat.thoughtBorder': r.borderStrong,

    'zen.debug.breakpointForeground': s.error,
    'zen.debug.breakpointDisabledForeground': r.fgDisabled,
    'zen.debug.breakpointGlyphForeground': r.surface,
    'zen.debug.pausedForeground': s.warning,
    'zen.debug.pausedLineBackground': withAlpha(s.warning, 0.15),
    'zen.debug.continueForeground': s.success,
    'zen.debug.stopForeground': s.error,
    'zen.debug.variableNameForeground': a.link,
    'zen.debug.consoleOutputForeground': a.link,
    'zen.debug.consoleErrorForeground': s.error,
  };
}
