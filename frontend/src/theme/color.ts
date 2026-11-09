import { clampChroma, formatHex, formatHex8, oklch, parse, rgb, wcagContrast } from 'culori';

export interface Oklch {
  l: number;
  c: number;
  h: number;
}

/** OKLCH to a gamut-clamped hex string (`#rrggbb`, or `#rrggbbaa` when alpha < 1). */
export function hex(l: number, c: number, h: number, alpha = 1): string {
  const color = clampChroma({ mode: 'oklch', l, c, h, alpha }, 'oklch');
  return alpha < 1 ? formatHex8(color) : formatHex(color);
}

export function parseOklch(value: string): Oklch | null {
  const color = oklch(value);
  if (!color) return null;
  return { l: color.l, c: color.c, h: color.h ?? 0 };
}

export function isColor(value: string): boolean {
  return parse(value) !== undefined;
}

export function withAlpha(color: string, alpha: number): string {
  const parsed = parse(color);
  if (!parsed) return color;
  return formatHex8({ ...parsed, alpha });
}

export function contrast(a: string, b: string): number {
  return wcagContrast(a, b);
}

/** Canonical `#rrggbb` or `#rrggbbaa` form of any CSS color, or `null` when the value is not a color. */
export function normalizeColor(value: string): string | null {
  const parsed = parse(value);
  if (!parsed) return null;
  return parsed.alpha !== undefined && parsed.alpha < 1 ? formatHex8(parsed) : formatHex(parsed);
}

/** `top` painted over `bottom`, as an opaque hex when `bottom` is opaque. */
export function composite(top: string, bottom: string): string {
  const over = rgb(top);
  const under = rgb(bottom);
  if (!over || !under) return top;
  const a = over.alpha ?? 1;
  const mix = (x: number, y: number) => x * a + y * (1 - a);
  return formatHex({ mode: 'rgb', r: mix(over.r, under.r), g: mix(over.g, under.g), b: mix(over.b, under.b) });
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
