import { describe, expect, it } from 'vitest';
import { editPreview, formatTokens, formatWhen, thinkingLevels, toolArg } from './model';

describe('formatting', () => {
  it('abbreviates token counts', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(12_400)).toBe('12.4k');
    expect(formatTokens(1_000_000)).toBe('1M');
    expect(formatTokens(2_097_152)).toBe('2.1M');
  });

  it('describes how long ago something happened', () => {
    const now = Date.parse('2026-01-10T12:00:00Z');
    expect(formatWhen('2026-01-10T11:59:50Z', now)).toBe('Just now');
    expect(formatWhen('2026-01-10T11:30:00Z', now)).toBe('30 min ago');
    expect(formatWhen('2026-01-10T07:00:00Z', now)).toBe('5 h ago');
    expect(formatWhen('2026-01-09T07:00:00Z', now)).toBe('Yesterday');
    expect(formatWhen('garbage', now)).toBe('');
  });
});

describe('toolArg', () => {
  it('picks what each tool is about', () => {
    expect(toolArg({ name: 'read_file', args: '{"path":"src/a.py"}' })).toBe('src/a.py');
    expect(toolArg({ name: 'grep', args: '{"pattern":"except","path":"src"}' })).toBe('"except" src');
    expect(toolArg({ name: 'run_command', args: '{"command":"pytest -q"}' })).toBe('pytest -q');
    expect(toolArg({ name: 'find_files', args: '{"pattern":"**/*.py","path":"src"}' })).toBe('**/*.py');
    expect(toolArg({ name: 'read_file', args: 'not json' })).toBe('');
  });
});

describe('thinkingLevels', () => {
  it('hides off where thinking cannot be disabled', () => {
    const levels = ['off', 'dynamic', 'low'];
    expect(thinkingLevels({ kind: 'budget', levels, canDisable: false, default: 'dynamic' })).toEqual(['dynamic', 'low']);
    expect(thinkingLevels({ kind: 'budget', levels, canDisable: true, default: 'dynamic' })).toEqual(levels);
  });
});

describe('editPreview', () => {
  it('counts and lists the changed lines', () => {
    const preview = editPreview({ original: 'a\nb\nc', proposed: 'a\nB\nc\nd' });
    expect(preview.added).toBe(2);
    expect(preview.removed).toBe(1);
    expect(preview.lines).toEqual([
      ['-', 'b'],
      ['+', 'B'],
      ['+', 'd'],
    ]);
  });

  it('treats a new or deleted file as all added or all removed', () => {
    expect(editPreview({ original: '', proposed: 'x\ny' })).toMatchObject({ added: 2, removed: 0 });
    expect(editPreview({ original: 'x\ny', proposed: '' })).toMatchObject({ added: 0, removed: 2 });
  });

  it('cuts long previews', () => {
    const text = Array.from({ length: 30 }, (_, i) => `l${i}`).join('\n');
    const preview = editPreview({ original: '', proposed: text }, 5);
    expect(preview.lines).toHaveLength(5);
    expect(preview.more).toBe(25);
  });
});
