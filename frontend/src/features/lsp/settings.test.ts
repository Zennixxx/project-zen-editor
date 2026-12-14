import { describe, expect, it } from 'vitest';
import { INTERPRETER_SETTING, mergedSettings, mergedSettingsJson, stringSetting } from './settings';

describe('lsp settings', () => {
  it('lets workspace values win and tolerates comments and trailing commas', () => {
    const sources = {
      user: '{\n // user\n "python.interpreterPath": "C:\\\\py\\\\user.exe", "editor.fontSize": 14,\n}',
      workspace: '{"python.interpreterPath": "C:\\\\w\\\\.venv\\\\Scripts\\\\python.exe"}',
    };
    expect(mergedSettings(sources)).toEqual({ 'python.interpreterPath': 'C:\\w\\.venv\\Scripts\\python.exe', 'editor.fontSize': 14 });
    expect(stringSetting(sources, INTERPRETER_SETTING)).toBe('C:\\w\\.venv\\Scripts\\python.exe');
    expect(JSON.parse(mergedSettingsJson(sources))).toEqual(mergedSettings(sources));
  });

  it('survives broken or empty files', () => {
    expect(mergedSettings({ user: '', workspace: '[1]' })).toEqual({});
    expect(stringSetting({ user: '{"csharp.project": 3}', workspace: '{}' }, 'csharp.project')).toBe('');
  });
});
