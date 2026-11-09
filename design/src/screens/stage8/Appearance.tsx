import { X } from 'lucide-react';
import { useDesign, useThemeSettings } from '../../app/store';
import { useResolvedTheme } from '../../app/useTheme';
import { DEFAULT_ACCENT } from '../../theme/accent';
import { ACCENT_SWATCHES } from '../../theme/accentPresets';
import { CODE_SIZES, DEFAULT_CODE_SIZE, DEFAULT_UI_SIZE, SETTING, UI_SIZES } from '../../theme/settings';
import type { TokenId } from '../../theme/tokenIds';
import { Workbench } from '../../shell/Workbench';
import { IconButton, Select, Toggle } from '../../ui';
import { SettingRow, SettingsShell } from './SettingsParts';

const sizes = (values: number[]) => values.map((v) => ({ value: String(v), label: `${v} px` }));

function ColorOverrides() {
  const { colors } = useThemeSettings();
  const setSetting = useDesign((s) => s.setSetting);
  const tokens = useResolvedTheme().tokens;
  const ids = Object.keys(colors) as TokenId[];
  if (ids.length === 0) return null;

  return (
    <ul className="mb-2 flex max-w-96 flex-col gap-1">
      {ids.map((id) => (
        <li key={id} className="flex items-center gap-2 text-xs">
          <input
            type="color"
            aria-label={id}
            value={tokens[id].slice(0, 7)}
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
  );
}

function Form() {
  const setSetting = useDesign((s) => s.setSetting);
  const openDrawer = () => useDesign.getState().set({ settingsDrawerOpen: true });
  const { accent, uiSize, codeSize, ligatures, colors } = useThemeSettings();
  const overrides = Object.keys(colors).length;

  return (
    <>
      <h2 className="mt-1 mb-1 text-lg font-semibold">Appearance</h2>
      <SettingRow title="Workbench: Accent Color" description="Generates focus, selection, button and link colors." modified={accent !== DEFAULT_ACCENT}>
        <div className="flex items-center gap-2">
          <input type="color" value={accent} onChange={(e) => setSetting([SETTING.accent], e.target.value)} className="h-7 w-10 cursor-pointer rounded-md bg-transparent" />
          {ACCENT_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              title={swatch}
              onClick={() => setSetting([SETTING.accent], swatch)}
              className={`size-5 rounded-full ${swatch === accent ? 'ring-foreground ring-2' : ''}`}
              style={{ background: swatch }}
            />
          ))}
        </div>
      </SettingRow>
      <SettingRow title="Window: UI Font Size" description="Controls the size of workbench text." modified={uiSize !== DEFAULT_UI_SIZE}>
        <Select className="w-28" value={String(uiSize)} options={sizes(UI_SIZES)} onChange={(v) => setSetting([SETTING.uiSize], Number(v))} />
      </SettingRow>
      <SettingRow title="Editor: Font Size" description="Controls the size of code text." modified={codeSize !== DEFAULT_CODE_SIZE}>
        <Select className="w-28" value={String(codeSize)} options={sizes(CODE_SIZES)} onChange={(v) => setSetting([SETTING.codeSize], Number(v))} />
      </SettingRow>
      <SettingRow title="Editor: Font Ligatures" description="Enables JetBrains Mono ligatures in code." modified={!ligatures}>
        <Toggle checked={ligatures} onChange={(e) => setSetting([SETTING.ligatures], e.target.checked)} />
      </SettingRow>
      <SettingRow title="Workbench: Color Customizations" description="Overrides any theme color token." modified={overrides > 0}>
        <ColorOverrides />
        <button type="button" onClick={openDrawer} className="text-textLink-foreground hover:text-textLink-activeForeground">
          Edit in settings.json
        </button>
      </SettingRow>
    </>
  );
}

export function Appearance() {
  return (
    <Workbench
      panel={null}
      editors={[
        [
          {
            id: 'settings',
            title: 'Settings',
            actions: 'editor',
            node: (
              <SettingsShell active="Appearance">
                <Form />
              </SettingsShell>
            ),
          },
        ],
      ]}
    />
  );
}
