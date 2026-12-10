import { parse } from 'jsonc-parser';
import type { SettingsSources } from '../theme/settings';
import { useSettings } from './settings';

export type AutoSave = 'off' | 'afterDelay' | 'onFocusChange' | 'onWindowChange';

export interface AppConfig {
  autoSave: AutoSave;
  autoSaveDelay: number;
  /** Enabled `files.exclude` globs. */
  filesExclude: string[];
  /** Shell id used by new terminals; empty picks the first detected shell. */
  terminalDefaultShell: string;
}

const AUTO_SAVE: readonly string[] = ['off', 'afterDelay', 'onFocusChange', 'onWindowChange'];
const DEFAULT_AUTO_SAVE_DELAY = 1000;
const DEFAULT_EXCLUDE: Record<string, boolean> = { '**/.git': true, '**/.svn': true, '**/.hg': true, '**/CVS': true, '**/.DS_Store': true, '**/Thumbs.db': true };

function parseObject(text: string): Record<string, unknown> {
  const value: unknown = parse(text, [], { allowTrailingComma: true });
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function booleanEntries(value: unknown): Record<string, boolean> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'));
}

/** Non-theme settings: workspace values win, `files.exclude` merges over the defaults. */
export function readConfig(sources: SettingsSources): AppConfig {
  const user = parseObject(sources.user);
  const workspace = parseObject(sources.workspace);
  const merged = { ...user, ...workspace };
  const autoSave = merged['files.autoSave'];
  const delay = merged['files.autoSaveDelay'];
  const shell = merged['terminal.defaultShell'];
  const exclude = { ...DEFAULT_EXCLUDE, ...booleanEntries(user['files.exclude']), ...booleanEntries(workspace['files.exclude']) };
  return {
    autoSave: typeof autoSave === 'string' && AUTO_SAVE.includes(autoSave) ? (autoSave as AutoSave) : 'off',
    autoSaveDelay: typeof delay === 'number' && delay >= 0 ? delay : DEFAULT_AUTO_SAVE_DELAY,
    filesExclude: Object.entries(exclude)
      .filter(([, enabled]) => enabled)
      .map(([glob]) => glob),
    terminalDefaultShell: typeof shell === 'string' ? shell : '',
  };
}

export const currentConfig = (): AppConfig => readConfig(useSettings.getState().sources);
