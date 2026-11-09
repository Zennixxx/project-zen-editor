import { hex } from './color';

export const RAMP_KEYS = [
  'canvas',
  'dim',
  'surface',
  'raised',
  'hover',
  'border',
  'borderStrong',
  'fgDisabled',
  'fgMuted',
  'fgSubtle',
  'fg',
] as const;

export type RampKey = (typeof RAMP_KEYS)[number];
export type Ramp = Record<RampKey, string>;

const HUE = 265;
const CHROMA = 0.006;
/** Foreground steps carry less chroma than backgrounds so text stays close to neutral. */
const FG_CHROMA_SCALE = 0.4;

/** OKLCH lightness for each step of the Graphite neutral ramp, dark to light. */
const LIGHTNESS: Record<RampKey, number> = {
  canvas: 0.15,
  dim: 0.185,
  surface: 0.215,
  raised: 0.25,
  hover: 0.285,
  border: 0.315,
  borderStrong: 0.4,
  fgDisabled: 0.52,
  fgMuted: 0.65,
  fgSubtle: 0.76,
  fg: 0.88,
};

export function buildRamp(): Ramp {
  const ramp = {} as Ramp;
  for (const key of RAMP_KEYS) {
    const chroma = key.startsWith('fg') ? CHROMA * FG_CHROMA_SCALE : CHROMA;
    ramp[key] = hex(LIGHTNESS[key], chroma, HUE);
  }
  return ramp;
}
