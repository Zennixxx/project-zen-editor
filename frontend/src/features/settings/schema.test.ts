import { describe, expect, it } from 'vitest';
import { FALLBACK_SCHEMA_ITEMS, isSettingModified, parseSettingsSchema, readSettingValue } from './schema';

describe('settings schema', () => {
  it('returns fallback items when schema is empty', () => {
    const items = parseSettingsSchema('');
    expect(items).toEqual(FALLBACK_SCHEMA_ITEMS);
    expect(items.length).toBeGreaterThan(0);
  });

  it('reads setting value from user source', () => {
    const sources = {
      user: JSON.stringify({ 'editor.fontSize': 18 }),
      workspace: '{}',
    };
    expect(readSettingValue(sources, 'user', 'editor.fontSize')).toBe(18);
    expect(readSettingValue(sources, 'workspace', 'editor.fontSize')).toBeUndefined();
  });

  it('checks if setting is modified', () => {
    const sources = {
      user: JSON.stringify({ 'editor.fontSize': 16, 'editor.tabSize': 4 }),
      workspace: '{}',
    };
    expect(isSettingModified(sources, 'user', 'editor.fontSize', 14)).toBe(true);
    expect(isSettingModified(sources, 'user', 'editor.tabSize', 4)).toBe(false);
    expect(isSettingModified(sources, 'user', 'non.existent', 'default')).toBe(false);
  });
});
