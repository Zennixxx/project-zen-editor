import { clamp, contrast, hex, parseOklch } from './color';

export const DEFAULT_ACCENT = '#4c8dff';

export interface AccentColors {
  base: string;
  hover: string;
  /** Text color on accent surfaces, picked by contrast. */
  foreground: string;
  link: string;
  linkActive: string;
  listSelection: string;
  textSelection: string;
  inactiveTextSelection: string;
}

const DARK_ON_ACCENT = '#14161a';
const LIGHT_ON_ACCENT = '#ffffff';

export function deriveAccent(input: string): AccentColors {
  const parsed = parseOklch(input) ?? parseOklch(DEFAULT_ACCENT);
  if (!parsed) throw new Error('DEFAULT_ACCENT is not a valid color');

  const { c, h } = parsed;
  const l = clamp(parsed.l, 0.5, 0.82);
  const base = hex(l, c, h);
  const linkL = Math.max(l, 0.72);

  return {
    base,
    hover: hex(Math.min(l + 0.05, 0.92), c, h),
    foreground: contrast(base, LIGHT_ON_ACCENT) >= contrast(base, DARK_ON_ACCENT) ? LIGHT_ON_ACCENT : DARK_ON_ACCENT,
    link: hex(linkL, Math.min(c, 0.17), h),
    linkActive: hex(Math.min(linkL + 0.06, 0.95), Math.min(c, 0.17), h),
    listSelection: hex(0.36, Math.min(c * 0.55, 0.1), h),
    textSelection: hex(l, c, h, 0.3),
    inactiveTextSelection: hex(l, c, h, 0.16),
  };
}
