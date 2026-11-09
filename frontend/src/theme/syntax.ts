import type { AccentColors } from './accent';
import { hex } from './color';
import type { Ramp } from './ramp';

export interface SyntaxColors {
  comment: string;
  keyword: string;
  string: string;
  number: string;
  function: string;
  type: string;
  variable: string;
  constant: string;
  operator: string;
  punctuation: string;
  decorator: string;
  escape: string;
  invalid: string;
}

/** Constants follow the accent so the accent choice is visible in code; the rest is fixed per theme. */
export function buildSyntax(r: Ramp, a: AccentColors): SyntaxColors {
  return {
    comment: r.fgMuted,
    keyword: hex(0.72, 0.14, 320),
    string: hex(0.78, 0.11, 140),
    number: hex(0.78, 0.12, 60),
    function: hex(0.82, 0.1, 95),
    type: hex(0.78, 0.1, 190),
    variable: hex(0.8, 0.07, 235),
    constant: a.link,
    operator: r.fgSubtle,
    punctuation: r.fgSubtle,
    decorator: hex(0.8, 0.1, 95),
    escape: hex(0.78, 0.1, 200),
    invalid: hex(0.68, 0.19, 25),
  };
}
