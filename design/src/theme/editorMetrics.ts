// Measured on real Monaco in the Stage 0 spike, except the diff widths (Stage 4).
export const EDITOR_METRICS = {
  /** Multiplier of the code font size. */
  lineHeight: 1.5,
  fontSmoothing: 'antialiased',
  gutterWidth: 72,
  glyphMarginWidth: 21,
  minimapWidth: 64,
  minimapLineHeight: 2,
  diffLineNumberWidth: 40,
  diffSignWidth: 16,
} as const;
