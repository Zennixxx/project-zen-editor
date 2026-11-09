import { composite, contrast } from './color';
import type { ResolvedTheme } from './resolver';
import type { TokenId } from './tokenIds';

export const TEXT_MIN = 4.5;
export const UI_MIN = 3;

interface Pair {
  fg: TokenId;
  /** Surface stack, top layer first; translucent layers are flattened onto the ones below. */
  on: TokenId[];
  min: number;
}

export interface ContrastIssue {
  fg: string;
  bg: string;
  fgColor: string;
  bgColor: string;
  ratio: number;
  min: number;
}

const text = (fg: TokenId, ...surfaces: TokenId[]): Pair[] => surfaces.map((bg) => ({ fg, on: [bg], min: TEXT_MIN }));
const ui = (fg: TokenId, ...surfaces: TokenId[]): Pair[] => surfaces.map((bg) => ({ fg, on: [bg], min: UI_MIN }));
const layered = (fg: TokenId, on: TokenId[], min = TEXT_MIN): Pair => ({ fg, on, min });

const PAIRS: Pair[] = [
  ...text('foreground', 'zen.canvas.background', 'sideBar.background', 'editor.background', 'panel.background', 'editorWidget.background', 'menu.background', 'notifications.background'),
  ...text('descriptionForeground', 'zen.canvas.background', 'sideBar.background', 'editor.background', 'panel.background', 'editorWidget.background', 'notifications.background'),
  ...text('errorForeground', 'sideBar.background', 'editor.background', 'panel.background', 'editorWidget.background'),
  ...text('zen.success.foreground', 'sideBar.background', 'editor.background', 'panel.background', 'editorWidget.background'),
  ...text('editorError.foreground', 'sideBar.background', 'panel.background', 'editorWidget.background', 'notifications.background'),
  ...text('editorWarning.foreground', 'sideBar.background', 'panel.background', 'editorWidget.background', 'notifications.background'),
  ...text('editorInfo.foreground', 'sideBar.background', 'panel.background', 'editorWidget.background', 'notifications.background'),

  ...text('titleBar.activeForeground', 'titleBar.activeBackground'),
  ...text('activityBar.foreground', 'activityBar.background'),
  ...ui('activityBar.inactiveForeground', 'activityBar.background'),
  ...ui('activityBar.activeBorder', 'activityBar.background'),
  ...text('sideBar.foreground', 'sideBar.background'),
  ...text('sideBarTitle.foreground', 'sideBar.background'),
  ...text('sideBarSectionHeader.foreground', 'sideBarSectionHeader.background'),
  ...text('list.hoverForeground', 'list.hoverBackground'),
  ...text('list.activeSelectionForeground', 'list.activeSelectionBackground'),
  ...text('foreground', 'list.inactiveSelectionBackground'),
  ...text('list.highlightForeground', 'editorWidget.background'),

  ...text('tab.activeForeground', 'tab.activeBackground'),
  ...text('tab.inactiveForeground', 'tab.inactiveBackground'),
  ...ui('tab.activeBorderTop', 'tab.activeBackground'),
  ...text('panelTitle.activeForeground', 'panel.background'),
  ...text('panelTitle.inactiveForeground', 'panel.background'),
  ...ui('panelTitle.activeBorder', 'panel.background'),
  ...text('statusBar.foreground', 'statusBar.background'),

  ...text('editor.foreground', 'editor.background', 'editor.lineHighlightBackground'),
  layered('editor.foreground', ['editor.selectionBackground', 'editor.background']),
  layered('editor.foreground', ['editor.findMatchBackground', 'editor.background']),
  ...ui('editorLineNumber.foreground', 'editor.background'),
  ...text('editorLineNumber.activeForeground', 'editor.lineHighlightBackground'),
  ...ui('editorCursor.foreground', 'editor.background'),
  ...ui('focusBorder', 'zen.canvas.background', 'sideBar.background', 'editor.background', 'input.background'),
  ...ui('editorError.foreground', 'editor.background'),
  ...ui('editorWarning.foreground', 'editor.background'),
  ...ui('editorInfo.foreground', 'editor.background'),
  ...ui('editorGutter.addedBackground', 'editor.background'),
  ...ui('editorGutter.modifiedBackground', 'editor.background'),
  ...ui('editorGutter.deletedBackground', 'editor.background'),

  ...text('editorSuggestWidget.foreground', 'editorSuggestWidget.background'),
  ...text('editorSuggestWidget.selectedForeground', 'editorSuggestWidget.selectedBackground'),
  ...text('editorHoverWidget.foreground', 'editorHoverWidget.background'),
  ...text('editorHoverWidget.highlightForeground', 'editorHoverWidget.background'),
  ...ui('symbolIcon.classForeground', 'editorSuggestWidget.background', 'sideBar.background'),
  ...ui('symbolIcon.functionForeground', 'editorSuggestWidget.background', 'sideBar.background'),
  ...ui('symbolIcon.methodForeground', 'sideBar.background'),
  ...ui('symbolIcon.propertyForeground', 'sideBar.background'),
  ...ui('symbolIcon.fieldForeground', 'sideBar.background'),
  ...ui('symbolIcon.variableForeground', 'editorSuggestWidget.background'),
  ...ui('symbolIcon.constantForeground', 'sideBar.background'),

  layered('editor.foreground', ['diffEditor.insertedLineBackground', 'editor.background']),
  layered('editor.foreground', ['diffEditor.removedLineBackground', 'editor.background']),
  layered('editor.foreground', ['diffEditor.insertedTextBackground', 'diffEditor.insertedLineBackground', 'editor.background']),
  layered('editor.foreground', ['diffEditor.removedTextBackground', 'diffEditor.removedLineBackground', 'editor.background']),

  ...text('input.foreground', 'input.background'),
  ...text('input.placeholderForeground', 'input.background'),
  ...text('dropdown.foreground', 'dropdown.background'),
  ...text('button.foreground', 'button.background', 'button.hoverBackground'),
  ...text('button.secondaryForeground', 'button.secondaryBackground', 'button.secondaryHoverBackground'),
  ...text('inputOption.activeForeground', 'inputOption.activeBackground'),
  ...ui('inputOption.activeBorder', 'input.background'),
  ...ui('inputValidation.errorBorder', 'input.background'),
  ...text('keybindingLabel.foreground', 'keybindingLabel.background'),
  ...text('zen.danger.foreground', 'zen.danger.background', 'zen.danger.hoverBackground'),
  ...text('zen.chip.foreground', 'zen.chip.background'),
  ...text('checkbox.foreground', 'checkbox.selectBackground'),
  ...ui('checkbox.selectBackground', 'sideBar.background', 'editor.background'),
  ...text('badge.foreground', 'badge.background'),
  ...ui('progressBar.background', 'sideBar.background', 'editor.background'),
  ...text('textLink.foreground', 'zen.canvas.background', 'sideBar.background', 'editor.background', 'editorWidget.background', 'notifications.background'),
  ...text('textLink.activeForeground', 'zen.canvas.background', 'sideBar.background', 'editor.background'),
  ...text('menu.foreground', 'menu.background'),
  ...text('menu.selectionForeground', 'menu.selectionBackground'),
  ...text('notifications.foreground', 'notifications.background'),

  ...text('gitDecoration.addedResourceForeground', 'sideBar.background'),
  ...text('gitDecoration.modifiedResourceForeground', 'sideBar.background'),
  ...text('gitDecoration.deletedResourceForeground', 'sideBar.background'),
  ...text('gitDecoration.untrackedResourceForeground', 'sideBar.background'),
  ...text('gitDecoration.conflictingResourceForeground', 'sideBar.background'),
  ...ui('gitDecoration.ignoredResourceForeground', 'sideBar.background'),

  ...text('terminal.foreground', 'terminal.background'),
  layered('terminal.foreground', ['terminal.selectionBackground', 'terminal.background']),
  layered('terminal.ansiRed', ['terminal.findMatchBackground', 'terminal.background']),
  ...ui('terminalCursor.foreground', 'terminal.background'),
  ...text('terminal.ansiRed', 'terminal.background'),
  ...text('terminal.ansiGreen', 'terminal.background'),
  ...text('terminal.ansiYellow', 'terminal.background'),
  ...text('terminal.ansiBlue', 'terminal.background'),
  ...text('terminal.ansiMagenta', 'terminal.background'),
  ...text('terminal.ansiCyan', 'terminal.background'),
  ...text('terminal.ansiWhite', 'terminal.background'),
  ...text('terminal.ansiBrightBlack', 'terminal.background'),
  ...text('terminal.ansiBrightRed', 'terminal.background'),
  ...text('terminal.ansiBrightGreen', 'terminal.background'),
  ...text('terminal.ansiBrightYellow', 'terminal.background'),
  ...text('terminal.ansiBrightBlue', 'terminal.background'),
  ...text('terminal.ansiBrightMagenta', 'terminal.background'),
  ...text('terminal.ansiBrightCyan', 'terminal.background'),
  ...text('terminal.ansiBrightWhite', 'terminal.background'),

  ...text('zen.chat.userForeground', 'zen.chat.userBackground'),
  ...text('zen.chat.agentForeground', 'sideBar.background'),
  ...text('foreground', 'zen.chat.codeBackground'),
  ...text('zen.chat.toolForeground', 'sideBar.background'),
  ...text('zen.chat.toolNameForeground', 'sideBar.background'),
  ...ui('zen.chat.toolErrorBorder', 'sideBar.background'),
  ...text('zen.chat.thoughtForeground', 'sideBar.background'),

  ...ui('zen.debug.breakpointForeground', 'editor.background'),
  ...ui('zen.debug.breakpointGlyphForeground', 'zen.debug.breakpointForeground'),
  ...ui('zen.debug.pausedForeground', 'editor.background', 'sideBar.background'),
  layered('editor.foreground', ['zen.debug.pausedLineBackground', 'editor.background']),
  ...ui('zen.debug.continueForeground', 'editorWidget.background', 'sideBar.background'),
  ...ui('zen.debug.stopForeground', 'editorWidget.background'),
  ...text('zen.debug.variableNameForeground', 'sideBar.background'),
  ...text('zen.debug.consoleOutputForeground', 'panel.background'),
  ...text('zen.debug.consoleErrorForeground', 'panel.background'),
];

function flatten(colors: string[]): string {
  return colors.reduceRight((under, top) => composite(top, under));
}

/** Pairs below their WCAG AA threshold. Colors are compared after translucent layers are flattened. */
export function checkContrast(theme: Pick<ResolvedTheme, 'tokens' | 'syntax'>): ContrastIssue[] {
  const issues: ContrastIssue[] = [];
  const check = (fg: string, fgColor: string, bg: string, bgColor: string, min: number) => {
    const ratio = contrast(composite(fgColor, bgColor), bgColor);
    if (ratio < min) issues.push({ fg, bg, fgColor, bgColor, ratio, min });
  };

  for (const pair of PAIRS) {
    check(pair.fg, theme.tokens[pair.fg], pair.on.join(' over '), flatten(pair.on.map((id) => theme.tokens[id])), pair.min);
  }
  const editorBackground = theme.tokens['editor.background'];
  for (const [name, color] of Object.entries(theme.syntax)) {
    check(`syntax.${name}`, color, 'editor.background', editorBackground, TEXT_MIN);
  }
  return issues;
}
