import { parse } from 'jsonc-parser';
import type { SettingsSources } from '../theme/settings';
import { useSettings } from './settings';

export type AutoSave = 'off' | 'afterDelay' | 'onFocusChange' | 'onWindowChange';
export type WordWrap = 'off' | 'on' | 'wordWrapColumn' | 'bounded';
export type MinimapSide = 'left' | 'right';
export type MinimapScale = 1 | 2 | 3;

export interface AppConfig {
  autoSave: AutoSave;
  autoSaveDelay: number;
  /** Enabled `files.exclude` globs. */
  filesExclude: string[];
  /** Shell id used by new terminals; empty picks the first detected shell. */
  terminalDefaultShell: string;
  tabSize: number;
  insertSpaces: boolean;
  wordWrap: WordWrap;
  minimapEnabled: boolean;
  minimapSide: MinimapSide;
  minimapScale: MinimapScale;
  minimapRenderCharacters: boolean;
  minimapMaxColumn: number;
  breadcrumbsEnabled: boolean;
}

const AUTO_SAVE: readonly string[] = ['off', 'afterDelay', 'onFocusChange', 'onWindowChange'];
const WORD_WRAP: readonly string[] = ['off', 'on', 'wordWrapColumn', 'bounded'];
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

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Non-theme settings: workspace values win, `files.exclude` merges over the defaults. */
export function readConfig(sources: SettingsSources): AppConfig {
  const user = parseObject(sources.user);
  const workspace = parseObject(sources.workspace);
  const merged = { ...user, ...workspace };
  const autoSave = merged['files.autoSave'];
  const delay = merged['files.autoSaveDelay'];
  const shell = merged['terminal.defaultShell'];
  const wordWrap = merged['editor.wordWrap'];
  const minimapSide = merged['editor.minimap.side'];
  const minimapScale = merged['editor.minimap.scale'];
  const exclude = { ...DEFAULT_EXCLUDE, ...booleanEntries(user['files.exclude']), ...booleanEntries(workspace['files.exclude']) };
  return {
    autoSave: typeof autoSave === 'string' && AUTO_SAVE.includes(autoSave) ? (autoSave as AutoSave) : 'off',
    autoSaveDelay: typeof delay === 'number' && delay >= 0 ? delay : DEFAULT_AUTO_SAVE_DELAY,
    filesExclude: Object.entries(exclude)
      .filter(([, enabled]) => enabled)
      .map(([glob]) => glob),
    terminalDefaultShell: typeof shell === 'string' ? shell : '',
    tabSize: clampInt(merged['editor.tabSize'], 4, 1, 8),
    insertSpaces: typeof merged['editor.insertSpaces'] === 'boolean' ? merged['editor.insertSpaces'] : true,
    wordWrap: typeof wordWrap === 'string' && WORD_WRAP.includes(wordWrap) ? (wordWrap as WordWrap) : 'off',
    minimapEnabled: typeof merged['editor.minimap.enabled'] === 'boolean' ? merged['editor.minimap.enabled'] : true,
    minimapSide: minimapSide === 'left' || minimapSide === 'right' ? minimapSide : 'right',
    minimapScale: minimapScale === 1 || minimapScale === 2 || minimapScale === 3 ? minimapScale : 1,
    minimapRenderCharacters: typeof merged['editor.minimap.renderCharacters'] === 'boolean' ? merged['editor.minimap.renderCharacters'] : false,
    minimapMaxColumn: clampInt(merged['editor.minimap.maxColumn'], 120, 40, 200),
    breadcrumbsEnabled: typeof merged['breadcrumbs.enabled'] === 'boolean' ? merged['breadcrumbs.enabled'] : true,
  };
}

export const currentConfig = (): AppConfig => readConfig(useSettings.getState().sources);
