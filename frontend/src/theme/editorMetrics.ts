// Measured on real Monaco: the editor values in the Stage 0 spike, the diff widths in Stage 4 (14 px code font).
export const EDITOR_METRICS = {
  /** Multiplier of the code font size. */
  lineHeight: 1.5,
  fontSmoothing: 'antialiased',
  gutterWidth: 72,
  glyphMarginWidth: 21,
  minimapWidth: 64,
  minimapLineHeight: 2,
  diffLineNumberWidth: 42,
  diffSignWidth: 16,
} as const;
