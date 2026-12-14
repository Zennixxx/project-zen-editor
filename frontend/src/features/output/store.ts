import { create } from 'zustand';

const MAX_LINES = 5000;

interface OutputState {
  /** Channel names in creation order. */
  channels: string[];
  lines: Record<string, string[]>;
  selected: string;
}

export const useOutput = create<OutputState>(() => ({ channels: [], lines: {}, selected: '' }));

/** Adds text (one or more lines) to a channel, creating it on first use. */
export function appendOutput(channel: string, text: string): void {
  const added = text.replace(/\r?\n$/, '').split(/\r?\n/);
  useOutput.setState((state) => {
    const known = state.channels.includes(channel);
    const lines = [...(state.lines[channel] ?? []), ...added];
    return {
      channels: known ? state.channels : [...state.channels, channel],
      lines: { ...state.lines, [channel]: lines.length > MAX_LINES ? lines.slice(-MAX_LINES) : lines },
      selected: state.selected || channel,
    };
  });
}

export function clearOutput(channel: string): void {
  useOutput.setState((state) => (state.lines[channel] ? { lines: { ...state.lines, [channel]: [] } } : state));
}

export function selectOutput(channel: string): void {
  useOutput.setState({ selected: channel });
}
