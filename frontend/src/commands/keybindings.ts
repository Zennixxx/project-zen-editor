import { evaluateWhen, type Context } from './when';

export interface Keybinding {
  /** Lowercase strokes separated by a space: `ctrl+k z`. */
  key: string;
  command: string;
  when?: string;
}

type KeyEventLike = Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'>;

const NAMED_CODES: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Escape: 'escape',
  Enter: 'enter',
  Tab: 'tab',
  Space: 'space',
  Backspace: 'backspace',
  Delete: 'delete',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

// Physical key codes keep shortcuts working on non-Latin layouts.
function keyName(code: string): string | null {
  const named = NAMED_CODES[code];
  if (named) return named;
  const letter = /^Key([A-Z])$/.exec(code)?.[1];
  if (letter) return letter.toLowerCase();
  const digit = /^Digit(\d)$/.exec(code)?.[1];
  if (digit) return digit;
  return /^F\d{1,2}$/.test(code) ? code.toLowerCase() : null;
}

/** The normalized stroke of a key event, or null for keys that cannot be bound (lone modifiers). */
export function strokeOf(event: KeyEventLike): string | null {
  const key = keyName(event.code);
  if (!key) return null;
  return [event.ctrlKey && 'ctrl', event.shiftKey && 'shift', event.altKey && 'alt', event.metaKey && 'meta', key].filter(Boolean).join('+');
}

const KEY_LABELS: Record<string, string> = { escape: 'Esc', up: '↑', down: '↓', left: '←', right: '→' };

function formatPart(part: string): string {
  return KEY_LABELS[part] ?? part.charAt(0).toUpperCase() + part.slice(1);
}

/** `ctrl+k z` becomes `Ctrl+K Z`. */
export function formatKey(key: string): string {
  return key
    .split(' ')
    .map((stroke) => stroke.split('+').map(formatPart).join('+'))
    .join(' ');
}

// Keys the shell needs (Ctrl+N/P history, Ctrl+K kill-line, Ctrl+W...) stay with the terminal; only these leave it.
const TERMINAL_ESCAPES: ReadonlySet<string> = new Set(['f1', 'ctrl+f5', 'ctrl+j', 'ctrl+b', 'ctrl+alt+b', 'ctrl+`', 'escape escape']);

/** Whether a binding still fires while a terminal has the keyboard focus. */
export function escapesTerminal(binding: Keybinding): boolean {
  if (binding.when?.includes('terminalFocus')) return true;
  if (TERMINAL_ESCAPES.has(binding.key)) return true;
  return (binding.key.split(' ')[0] ?? '').split('+').includes('shift');
}

export type PressResult = { kind: 'run'; command: string } | { kind: 'chord' } | { kind: 'none' };

/** Matches strokes against bindings. Later bindings win, so user bindings can be appended. */
export class KeybindingResolver {
  private pending: string | null = null;
  private readonly bindings: readonly Keybinding[];

  constructor(bindings: readonly Keybinding[]) {
    this.bindings = bindings;
  }

  press(stroke: string, context: Context): PressResult {
    const sequence = this.pending ? `${this.pending} ${stroke}` : stroke;
    const hadPending = this.pending !== null;
    this.pending = null;

    const inTerminal = Boolean(context.terminalFocus);
    const active = this.bindings.filter((binding) => evaluateWhen(binding.when, context) && (!inTerminal || escapesTerminal(binding)));
    for (let i = active.length - 1; i >= 0; i -= 1) {
      const binding = active[i];
      if (binding?.key === sequence) return { kind: 'run', command: binding.command };
    }
    if (active.some((binding) => binding.key.startsWith(`${sequence} `))) {
      this.pending = sequence;
      return { kind: 'chord' };
    }
    return hadPending ? { kind: 'chord' } : { kind: 'none' };
  }
}
