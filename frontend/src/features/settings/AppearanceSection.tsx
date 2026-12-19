import { Plus, Trash2, X } from 'lucide-react';
import { useSettings, useThemeSettings } from '../../store/settings';
import { useThemes } from '../../store/themes';
import { DEFAULT_ACCENT } from '../../theme/accent';
import { ACCENT_SWATCHES } from '../../theme/accentPresets';
import { CODE_SIZES, DEFAULT_CODE_SIZE, DEFAULT_UI_SIZE, SETTING, THEME_NAME, UI_SIZES, type SettingsScope } from '../../theme/settings';
import type { TokenId } from '../../theme/tokenIds';
import { Button, IconButton, Select, Toggle } from '../../ui';
import { SettingRow } from './SettingRow';

const sizes = (values: readonly number[]) => values.map((v) => ({ value: String(v), label: `${v} px` }));

interface AppearanceSectionProps {
  scope: SettingsScope;
  onOpenJson?: () => void;
}

export function AppearanceSection({ scope, onOpenJson }: AppearanceSectionProps) {
  const setValue = useSettings((s) => (scope === 'workspace' ? s.setWorkspaceValue : s.setValue));
  const { themeName, accent, uiSize, codeSize, ligatures, colors } = useThemeSettings();
  const { imported, importNewTheme, removeTheme } = useThemes();

  const themeOptions = [
    { value: THEME_NAME, label: THEME_NAME },
    ...imported.map((t) => ({ value: t.name, label: t.name })),
  ];

  const activeImportedTheme = imported.find((t) => t.name === themeName);
  const colorIds = Object.keys(colors) as TokenId[];

  const setSetting = (path: string[], value: unknown) => {
    setValue(path, value);
  };

  return (
    <div className="flex flex-col gap-2">
      <h2 className="mt-1 mb-1 text-lg font-semibold">Appearance</h2>

      <SettingRow
        title="Workbench: Color Theme"
        description="Specifies the color theme used in the workbench."
        modified={themeName !== THEME_NAME}
        onReset={() => setSetting([SETTING.theme], THEME_NAME)}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Select
            className="w-56"
            value={themeName}
            options={themeOptions}
            onChange={(val) => setSetting([SETTING.theme], val)}
          />
          <Button variant="secondary" onClick={() => void importNewTheme()}>
            <Plus size={13} className="mr-1 inline" />
            Import VS Code Theme…
          </Button>
          {activeImportedTheme && (
            <IconButton
              label={`Delete theme ${activeImportedTheme.name}`}
              size="sm"
              onClick={() => void removeTheme(activeImportedTheme.id)}
            >
              <Trash2 size={13} />
            </IconButton>
          )}
        </div>
      </SettingRow>

      <SettingRow
        title="Workbench: Accent Color"
        description="Generates focus, selection, button and link colors."
        modified={accent !== DEFAULT_ACCENT}
        onReset={() => setSetting([SETTING.accent], DEFAULT_ACCENT)}
      >
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label="Custom accent color"
            value={accent}
            onChange={(e) => setSetting([SETTING.accent], e.target.value)}
            className="h-7 w-10 cursor-pointer rounded-md bg-transparent"
          />
          {ACCENT_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              title={swatch}
              onClick={() => setSetting([SETTING.accent], swatch)}
              className={`size-5 rounded-full ${swatch === accent ? 'ring-foreground ring-2' : ''}`}
              style={{ backgroundColor: swatch }}
            />
          ))}
        </div>
      </SettingRow>

      <SettingRow
        title="Window: UI Font Size"
        description="Controls the size of workbench text."
        modified={uiSize !== DEFAULT_UI_SIZE}
        onReset={() => setSetting([SETTING.uiSize], DEFAULT_UI_SIZE)}
      >
        <Select
          className="w-28"
          value={String(uiSize)}
          options={sizes(UI_SIZES)}
          onChange={(v) => setSetting([SETTING.uiSize], Number(v))}
        />
      </SettingRow>

      <SettingRow
        title="Editor: Font Size"
        description="Controls the size of code text."
        modified={codeSize !== DEFAULT_CODE_SIZE}
        onReset={() => setSetting([SETTING.codeSize], DEFAULT_CODE_SIZE)}
      >
        <Select
          className="w-28"
          value={String(codeSize)}
          options={sizes(CODE_SIZES)}
          onChange={(v) => setSetting([SETTING.codeSize], Number(v))}
        />
      </SettingRow>

      <SettingRow
        title="Editor: Font Ligatures"
        description="Enables JetBrains Mono ligatures in code."
        modified={!ligatures}
        onReset={() => setSetting([SETTING.ligatures], true)}
      >
        <Toggle checked={ligatures} onChange={(e) => setSetting([SETTING.ligatures], e.target.checked)} />
      </SettingRow>

      <SettingRow
        title="Workbench: Color Customizations"
        description="Overrides any theme color token."
        modified={colorIds.length > 0}
        onReset={() => setSetting([SETTING.colors], {})}
      >
        {colorIds.length > 0 && (
          <ul className="mb-2 flex max-w-96 flex-col gap-1">
            {colorIds.map((id) => (
              <li key={id} className="flex items-center gap-2 text-xs">
                <input
                  type="color"
                  aria-label={id}
                  value={colors[id]?.slice(0, 7) || accent}
                  onChange={(e) => setSetting([SETTING.colors, id], e.target.value)}
                  className="h-5 w-7 shrink-0 cursor-pointer bg-transparent"
                />
                <span className="min-w-0 flex-1 truncate font-mono">{id}</span>
                <IconButton label={`Remove ${id} override`} size="sm" onClick={() => setSetting([SETTING.colors, id], undefined)}>
                  <X size={12} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
        {onOpenJson && (
          <button
            type="button"
            onClick={onOpenJson}
            className="text-textLink-foreground hover:text-textLink-activeForeground text-xs"
          >
            Edit in settings.json
          </button>
        )}
      </SettingRow>
    </div>
  );
}
