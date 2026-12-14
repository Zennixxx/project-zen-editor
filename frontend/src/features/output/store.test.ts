import { beforeEach, describe, expect, it } from 'vitest';
import { appendOutput, clearOutput, selectOutput, useOutput } from './store';

beforeEach(() => useOutput.setState({ channels: [], lines: {}, selected: '' }));

describe('output store', () => {
  it('creates channels on first use and selects the first one', () => {
    appendOutput('basedpyright', 'started');
    appendOutput('ruff', 'a\nb\n');
    const state = useOutput.getState();
    expect(state.channels).toEqual(['basedpyright', 'ruff']);
    expect(state.lines.ruff).toEqual(['a', 'b']);
    expect(state.selected).toBe('basedpyright');
  });

  it('keeps only the newest lines', () => {
    appendOutput('x', Array.from({ length: 6000 }, (_, i) => String(i)).join('\n'));
    const lines = useOutput.getState().lines.x ?? [];
    expect(lines).toHaveLength(5000);
    expect(lines.at(-1)).toBe('5999');
  });

  it('clears and switches channels', () => {
    appendOutput('x', 'a');
    clearOutput('x');
    selectOutput('y');
    expect(useOutput.getState().lines.x).toEqual([]);
    expect(useOutput.getState().selected).toBe('y');
  });
});
