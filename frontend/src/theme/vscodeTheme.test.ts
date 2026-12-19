import { describe, expect, it } from 'vitest';
import { parseVscodeTheme } from './vscodeTheme';

describe('parseVscodeTheme', () => {
  it('parses minimal VS Code theme JSON', () => {
    const raw = JSON.stringify({
      name: 'Test Theme',
      type: 'dark',
      colors: {
        'editor.background': '#1f2430',
        'editor.foreground': '#cbccc6',
        focusBorder: '#ffcc66',
      },
      tokenColors: [
        {
          name: 'Comments',
          scope: 'comment, punctuation.definition.comment',
          settings: {
            foreground: '#5c6773',
            fontStyle: 'italic',
          },
        },
      ],
    });

    const parsed = parseVscodeTheme(raw, 'Fallback');
    expect(parsed.name).toBe('Test Theme');
    expect(parsed.type).toBe('dark');
    expect(parsed.accent).toBe('#ffcc66');
    expect(parsed.colors['editor.background']).toBe('#1f2430');
    expect(parsed.colors['editor.foreground']).toBe('#cbccc6');
    expect(parsed.colors['zen.canvas.background']).toBe('#1f2430');
    expect(parsed.tokenColors).toHaveLength(1);
    expect(parsed.tokenColors[0]?.scope).toEqual(['comment', 'punctuation.definition.comment']);
    expect(parsed.tokenColors[0]?.settings.foreground).toBe('#5c6773');
    expect(parsed.tokenColors[0]?.settings.fontStyle).toBe('italic');
  });

  it('handles invalid / empty JSON gracefully', () => {
    const parsed = parseVscodeTheme('invalid json', 'My Theme');
    expect(parsed.name).toBe('My Theme');
    expect(parsed.type).toBe('dark');
    expect(parsed.colors).toEqual({});
    expect(parsed.tokenColors).toEqual([]);
  });

  it('extracts light theme type and derives fallback accent', () => {
    const raw = JSON.stringify({
      name: 'Light Theme',
      type: 'light',
      colors: {
        'editor.background': '#ffffff',
      },
    });

    const parsed = parseVscodeTheme(raw, 'Fallback');
    expect(parsed.name).toBe('Light Theme');
    expect(parsed.type).toBe('light');
    expect(parsed.accent).toBeDefined();
    expect(parsed.colors['editor.background']).toBe('#ffffff');
  });
});
