import { parse } from 'jsonc-parser';
import { create } from 'zustand';
import { EVENTS, onEvent } from '../services/events';
import { readKeybindings, writeKeybindings } from '../services/settings';
import type { Keybinding } from './keybindings';

export interface UserKeybindingEntry {
  key: string;
  command: string;
  when?: string;
}

export interface MergedKeybinding {
  key: string;
  command: string;
  when?: string;
  source: 'default' | 'user';
}

export interface KeybindingConflict {
  command: string;
  key: string;
  when?: string;
  source: 'default' | 'user';
}

function normalizeKey(key: string): string {
  return key
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((stroke) => stroke.split('+').sort().join('+'))
    .join(' ');
}

/** Merges default keybindings with user overrides (-command removals and user key assignments). */
export function mergeKeybindings(defaults: readonly Keybinding[], overrides: readonly UserKeybindingEntry[]): MergedKeybinding[] {
  const removedCommands = new Set<string>();
  const removedPairs = new Set<string>();

  for (const entry of overrides) {
    if (entry.command.startsWith('-')) {
      const cmd = entry.command.slice(1);
      if (entry.key) {
        removedPairs.add(`${cmd}::${normalizeKey(entry.key)}`);
      } else {
        removedCommands.add(cmd);
      }
    }
  }

  const result: MergedKeybinding[] = [];
  const overriddenDefaults = new Set<string>();

  const positiveOverrides = overrides.filter((o) => !o.command.startsWith('-'));

  for (const def of defaults) {
    if (removedCommands.has(def.command)) continue;
    if (removedPairs.has(`${def.command}::${normalizeKey(def.key)}`)) continue;

    const userOverride = positiveOverrides.find((o) => o.command === def.command && (o.when ?? '') === (def.when ?? ''));
    if (userOverride) {
      overriddenDefaults.add(`${def.command}::${def.when ?? ''}`);
      result.push({
        key: userOverride.key,
        command: userOverride.command,
        when: userOverride.when ?? def.when,
        source: 'user',
      });
    } else {
      result.push({
        key: def.key,
        command: def.command,
        when: def.when,
        source: 'default',
      });
    }
  }

  for (const userEntry of positiveOverrides) {
    const key = `${userEntry.command}::${userEntry.when ?? ''}`;
    if (!overriddenDefaults.has(key)) {
      result.push({
        key: userEntry.key,
        command: userEntry.command,
        when: userEntry.when,
        source: 'user',
      });
    }
  }

  return result;
}

/** Finds all keybindings conflicting with the given key sequence. */
export function findConflicts(
  entries: readonly MergedKeybinding[],
  key: string,
  _when?: string,
  excludeCommand?: string,
): KeybindingConflict[] {
  const norm = normalizeKey(key);
  if (!norm) return [];

  return entries
    .filter((entry) => normalizeKey(entry.key) === norm && entry.command !== excludeCommand)
    .map((entry) => ({
      command: entry.command,
      key: entry.key,
      when: entry.when,
      source: entry.source,
    }));
}

interface UserKeybindingsStore {
  overrides: UserKeybindingEntry[];
  recording: boolean;
  setRecording: (recording: boolean) => void;
  loadOverrides: () => Promise<void>;
  setCommandKeybinding: (command: string, key: string, when?: string) => Promise<void>;
  removeKeybinding: (command: string, key?: string) => Promise<void>;
  resetCommandKeybinding: (command: string) => Promise<void>;
}

function parseOverrides(text: string): UserKeybindingEntry[] {
  try {
    const parsed: unknown = parse(text, [], { allowTrailingComma: true });
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is UserKeybindingEntry =>
        typeof item === 'object' && item !== null && typeof item.command === 'string' && typeof item.key === 'string',
    );
  } catch {
    return [];
  }
}

export const useUserKeybindings = create<UserKeybindingsStore>((set, get) => ({
  overrides: [],
  recording: false,
  setRecording: (recording) => set({ recording }),

  loadOverrides: async () => {
    try {
      const text = await readKeybindings();
      set({ overrides: parseOverrides(text) });
    } catch (error) {
      console.error('load keybindings failed', error);
    }
  },

  setCommandKeybinding: async (command, key, when) => {
    const current = get().overrides.filter((o) => o.command !== command && o.command !== `-${command}`);
    const next: UserKeybindingEntry[] = [...current, { command, key, when: when || undefined }];
    set({ overrides: next });
    await writeKeybindings(`${JSON.stringify(next, null, 2)}\n`);
  },

  removeKeybinding: async (command, key) => {
    const current = get().overrides.filter((o) => o.command !== command);
    const removalEntry: UserKeybindingEntry = { command: `-${command}`, key: key ?? '' };
    const next = [...current, removalEntry];
    set({ overrides: next });
    await writeKeybindings(`${JSON.stringify(next, null, 2)}\n`);
  },

  resetCommandKeybinding: async (command) => {
    const next = get().overrides.filter((o) => o.command !== command && o.command !== `-${command}`);
    set({ overrides: next });
    await writeKeybindings(`${JSON.stringify(next, null, 2)}\n`);
  },
}));

/** Starts user keybindings sync and returns unsubscribe cleanup. */
export function startUserKeybindings(): () => void {
  void useUserKeybindings.getState().loadOverrides();
  return onEvent(EVENTS.keybindingsChanged, () => void useUserKeybindings.getState().loadOverrides());
}
