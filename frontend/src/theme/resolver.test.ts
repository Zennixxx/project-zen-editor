import { describe, expect, it } from 'vitest';
import { exportThemeJson, resolveTheme } from './resolver';
import { parseVscodeTheme } from './vscodeTheme';

describe('Stage D/1/8 DoD: theme resolution, accent and overrides', () => {
  it('recolors accent-derived tokens and TextMate theme when accent changes', () => {
    const blue = resolveTheme({ accent: '#4c8dff' });
    const rose = resolveTheme({ accent: '#e5578a' });

    expect(blue.accent).toBe('#4c8dff');
    expect(rose.accent).toBe('#e5578a');
    expect(rose.tokens.focusBorder).not.toBe(blue.tokens.focusBorder);
    expect(rose.tokens['button.background']).not.toBe(blue.tokens['button.background']);
    expect(rose.textMate.colors['editorCursor.foreground']).not.toBe(blue.textMate.colors['editorCursor.foreground']);
  });

  it('applies workbench.colorCustomizations without clobbering unrelated tokens', () => {
    const base = resolveTheme({ accent: '#4c8dff' });
    const overridden = resolveTheme({
      accent: '#4c8dff',
      colors: { 'editor.background': '#111111' },
    });

    expect(overridden.tokens['editor.background']).toBe('#111111');
    expect(overridden.tokens['sideBar.background']).toBe(base.tokens['sideBar.background']);
  });

  it('applies syntax customizations to syntax tokens and TextMate rules', () => {
    const themed = resolveTheme({
      accent: '#4c8dff',
      syntax: {
        categories: { comments: { foreground: '#6a9955', fontStyle: 'italic' } },
        rules: [{ scope: ['keyword.control'], settings: { foreground: '#ff00ff' } }],
      },
    });

    expect(themed.syntax.comment).toBe('#6a9955');
    expect(themed.textMate.tokenColors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ settings: { fontStyle: 'italic' } }),
        expect.objectContaining({ scope: ['keyword.control'], settings: { foreground: '#ff00ff' } }),
      ]),
    );
  });

  it('merges an imported VS Code theme and exports valid theme JSON', () => {
    const imported = parseVscodeTheme(
      JSON.stringify({
        name: 'Custom Dark',
        type: 'dark',
        colors: { 'editor.background': '#101216', focusBorder: '#ff8800' },
        tokenColors: [{ scope: 'string', settings: { foreground: '#98c379' } }],
      }),
    );
    const resolved = resolveTheme({ accent: '', imported });

    expect(resolved.name).toBe('Custom Dark');
    expect(resolved.tokens['editor.background']).toBe('#101216');
    expect(resolved.textMate.tokenColors).toEqual(
      expect.arrayContaining([expect.objectContaining({ scope: ['string'], settings: { foreground: '#98c379' } })]),
    );

    const exported = JSON.parse(exportThemeJson(resolved)) as { name: string; colors: Record<string, string>; tokenColors: unknown[] };
    expect(exported.name).toBe('Custom Dark');
    expect(exported.colors['editor.background']).toBe('#101216');
    expect(exported.tokenColors.length).toBeGreaterThan(0);
  });
});
