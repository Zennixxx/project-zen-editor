import type { FileEdit, Model, ThinkingCaps, ToolCall } from '../../services/agent';
import { diffHunks } from '../editor/lineDiff';

export const modelOf = (models: readonly Model[], id: string): Model | undefined => models.find((model) => model.id === id);

/** `12.4k`, `1M`. */
export function formatTokens(count: number): string {
  if (count >= 1_000_000) return `${Number((count / 1_000_000).toFixed(1))}M`;
  if (count >= 1000) return `${Number((count / 1000).toFixed(1))}k`;
  return String(count);
}

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export function formatWhen(iso: string, now: number = Date.now()): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return '';
  const age = Math.max(0, now - time);
  if (age < MINUTE_MS) return 'Just now';
  if (age < HOUR_MS) return `${Math.floor(age / MINUTE_MS)} min ago`;
  if (age < DAY_MS) return `${Math.floor(age / HOUR_MS)} h ago`;
  if (age < 2 * DAY_MS) return 'Yesterday';
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** The one value that says what a tool call is about, for the card's title row. */
export function toolArg(tool: Pick<ToolCall, 'name' | 'args'>): string {
  let args: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(tool.args);
    if (typeof parsed === 'object' && parsed !== null) args = parsed as Record<string, unknown>;
  } catch {
    return '';
  }
  const text = (key: string): string => (typeof args[key] === 'string' ? args[key] : '');
  const first = (): string => Object.values(args).find((value): value is string => typeof value === 'string') ?? '';
  switch (tool.name) {
    case 'grep': {
      const pattern = text('pattern') || text('query');
      return [pattern && `"${pattern}"`, text('path')].filter(Boolean).join(' ') || first();
    }
    case 'find_files':
      return text('pattern') || text('path') || first();
    case 'run_command':
      return text('command') || first();
    default:
      return text('path') || text('pattern') || first();
  }
}

/** Levels the picker offers for a model; `off` is hidden where thinking cannot be disabled. */
export function thinkingLevels(caps: ThinkingCaps): string[] {
  return caps.levels.filter((level) => caps.canDisable || level !== 'off');
}

export function thinkingLabel(model: Model | undefined, value: string): string {
  if (!model) return '';
  return value || model.thinking.default || 'default';
}

export interface EditPreview {
  added: number;
  removed: number;
  /** Changed lines with their sign, cut to `limit`. */
  lines: [sign: '+' | '-', text: string][];
  more: number;
}

const toLines = (text: string): string[] => (text === '' ? [] : text.replaceAll('\r\n', '\n').split('\n'));

export function editPreview(edit: Pick<FileEdit, 'original' | 'proposed'>, limit = 8): EditPreview {
  const before = toLines(edit.original);
  const after = toLines(edit.proposed);
  const lines: EditPreview['lines'] = [];
  let added = 0;
  let removed = 0;
  for (const hunk of diffHunks(before, after)) {
    for (const text of before.slice(hunk.aStart, hunk.aEnd)) lines.push(['-', text]);
    for (const text of after.slice(hunk.bStart, hunk.bEnd)) lines.push(['+', text]);
    removed += hunk.aEnd - hunk.aStart;
    added += hunk.bEnd - hunk.bStart;
  }
  return { added, removed, lines: lines.slice(0, limit), more: Math.max(0, lines.length - limit) };
}
