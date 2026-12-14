import { parse } from 'jsonc-parser';
import type { SettingsSources } from '../../theme/settings';

export const INTERPRETER_SETTING = 'python.interpreterPath';
export const PROJECT_SETTING = 'csharp.project';

function parseObject(text: string): Record<string, unknown> {
  const value: unknown = parse(text, [], { allowTrailingComma: true, disallowComments: false });
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** User and workspace settings merged (workspace wins), as the plain JSON the Go side expects. */
export function mergedSettings(sources: SettingsSources): Record<string, unknown> {
  return { ...parseObject(sources.user), ...parseObject(sources.workspace) };
}

export const mergedSettingsJson = (sources: SettingsSources): string => JSON.stringify(mergedSettings(sources));

export function stringSetting(sources: SettingsSources, key: string): string {
  const value = mergedSettings(sources)[key];
  return typeof value === 'string' ? value : '';
}
