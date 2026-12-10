import { EDITOR_METRICS } from './editorMetrics';
import { CODE_FONT_STACK, UI_FONT_STACK } from './fonts';
import type { ResolvedTheme } from './resolver';
import { EASING, MOTION, RADIUS, SHADOWS } from './scale';
import { SIZES } from './sizes';
import { cssName, TOKEN_IDS } from './tokenIds';

export interface RootStyleInput {
  theme: ResolvedTheme;
  ligatures: boolean;
  uiSize: number;
  codeSize: number;
}

/** Every token and typography/size value as a `:root` CSS variable block. */
export function buildRootCss(input: RootStyleInput): string {
  const out: string[] = ['color-scheme:dark'];

  for (const id of TOKEN_IDS) out.push(`--zen-${cssName(id)}:${input.theme.tokens[id]}`);
  for (const [name, px] of Object.entries(SIZES)) out.push(`--zen-size-${name}:${px}px`);

  for (const [name, px] of Object.entries(RADIUS)) out.push(`--zen-radius-${name}:${px}px`);
  for (const [name, shadow] of Object.entries(SHADOWS)) out.push(`--zen-shadow-${name}:${shadow} var(--zen-widget-shadow)`);
  for (const [name, ms] of Object.entries(MOTION)) out.push(`--zen-motion-${name}:${ms}ms`);
  out.push(`--zen-ease:${EASING}`);

  out.push(`--zen-font-ui:${UI_FONT_STACK}`);
  out.push(`--zen-font-code:${CODE_FONT_STACK}`);
  out.push(`--zen-font-size-ui:${input.uiSize}px`);
  out.push(`--zen-font-size-code:${input.codeSize}px`);
  out.push(`--zen-code-line-height:${EDITOR_METRICS.lineHeight}`);
  out.push(`--zen-code-font-smoothing:${EDITOR_METRICS.fontSmoothing}`);
  out.push(`--zen-code-gutter-width:${EDITOR_METRICS.gutterWidth}px`);
  out.push(`--zen-code-glyph-margin-width:${EDITOR_METRICS.glyphMarginWidth}px`);
  out.push(`--zen-code-minimap-width:${EDITOR_METRICS.minimapWidth}px`);
  out.push(`--zen-code-minimap-line-height:${EDITOR_METRICS.minimapLineHeight}px`);
  out.push(`--zen-code-diff-line-number-width:${EDITOR_METRICS.diffLineNumberWidth}px`);
  out.push(`--zen-code-diff-sign-width:${EDITOR_METRICS.diffSignWidth}px`);
  out.push(`--zen-code-ligatures:${input.ligatures ? 'normal' : 'none'}`);

  return `:root{${out.join(';')}}`;
}
