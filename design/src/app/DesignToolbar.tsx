import { useEffect, type ReactNode } from 'react';
import { ACCENT_SWATCHES } from '../theme/accentPresets';
import { SETTING } from '../theme/settings';
import { useDesign, useThemeSettings, WINDOW_PRESETS, type WindowPresetId } from './store';

interface SegmentedProps<T extends string> {
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
}

function Segmented<T extends string>({ options, labels, value, onChange }: SegmentedProps<T>) {
  return (
    <div className="border-input-border flex overflow-hidden rounded border">
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          className={`flex-1 px-2 py-1 text-[11px] ${
            option === value
              ? 'bg-button-background text-button-foreground'
              : 'bg-input-background text-foreground hover:bg-list-hoverBackground'
          }`}
        >
          {labels[option]}
        </button>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-2.5">
      <div className="text-descriptionForeground mb-1 text-[10px] font-medium tracking-wide uppercase">{label}</div>
      {children}
    </div>
  );
}

export function DesignToolbar() {
  const s = useDesign();
  const theme = useThemeSettings();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.key === '`') {
        event.preventDefault();
        useDesign.getState().set({ toolbarOpen: !useDesign.getState().toolbarOpen });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!s.toolbarOpen) return null;

  const windowIds = Object.keys(WINDOW_PRESETS) as WindowPresetId[];
  const windowLabels = Object.fromEntries(windowIds.map((id) => [id, WINDOW_PRESETS[id].label])) as Record<WindowPresetId, string>;

  return (
    <aside className="bg-menu-background text-menu-foreground border-menu-border fixed right-4 bottom-4 z-50 max-h-[calc(100vh-2rem)] w-64 overflow-auto rounded-lg border p-3 text-[11px]"
      style={{ boxShadow: 'var(--zen-shadow-float)' }}
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-xs font-semibold">Design toolbar</span>
        <div className="flex gap-1">
          <button type="button" onClick={s.reset} className="text-textLink-foreground hover:text-textLink-activeForeground px-1">
            Reset
          </button>
          <button
            type="button"
            title="Hide (Ctrl+`)"
            onClick={() => s.set({ toolbarOpen: false })}
            className="text-descriptionForeground hover:text-foreground px-1"
          >
            ✕
          </button>
        </div>
      </div>

      <Row label="Accent">
        <div className="flex items-center gap-1.5">
          <input
            type="color"
            value={theme.accent}
            onChange={(event) => s.setSetting([SETTING.accent], event.target.value)}
            className="h-6 w-8 shrink-0 cursor-pointer bg-transparent"
          />
          <div className="flex flex-wrap gap-1">
            {ACCENT_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                title={swatch}
                onClick={() => s.setSetting([SETTING.accent], swatch)}
                className={`size-4 rounded-full ${swatch === theme.accent ? 'ring-foreground ring-2' : ''}`}
                style={{ background: swatch }}
              />
            ))}
          </div>
        </div>
      </Row>

      <Row label="Code ligatures">
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={theme.ligatures} onChange={(event) => s.setSetting([SETTING.ligatures], event.target.checked)} />
          JetBrains Mono ligatures
        </label>
      </Row>

      <Row label={`UI size ${theme.uiSize}px`}>
        <input
          type="range"
          min={12}
          max={14}
          step={1}
          value={theme.uiSize}
          onChange={(event) => s.setSetting([SETTING.uiSize], Number(event.target.value))}
          className="w-full"
        />
      </Row>

      <Row label={`Code size ${theme.codeSize}px`}>
        <input
          type="range"
          min={13}
          max={16}
          step={1}
          value={theme.codeSize}
          onChange={(event) => s.setSetting([SETTING.codeSize], Number(event.target.value))}
          className="w-full"
        />
      </Row>

      <Row label="Settings JSON">
        <button
          type="button"
          onClick={() => s.set({ settingsDrawerOpen: !s.settingsDrawerOpen })}
          className="border-input-border bg-input-background hover:bg-list-hoverBackground w-full rounded border px-2 py-1"
        >
          {s.settingsDrawerOpen ? 'Close drawer' : 'Open drawer'}
        </button>
      </Row>

      <Row label="Layout">
        <div className="flex flex-col gap-1.5">
          <Segmented
            options={['left', 'right'] as const}
            labels={{ left: 'Sidebar left', right: 'Sidebar right' }}
            value={s.layout.sidebar}
            onChange={(sidebar) => s.set({ layout: { ...s.layout, sidebar } })}
          />
          <Segmented
            options={['bottom', 'right'] as const}
            labels={{ bottom: 'Panel bottom', right: 'Panel right' }}
            value={s.layout.panel}
            onChange={(panel) => s.set({ layout: { ...s.layout, panel } })}
          />
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={s.layout.agent} onChange={(event) => s.set({ layout: { ...s.layout, agent: event.target.checked } })} />
            AI panel
          </label>
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={s.layout.zen} onChange={(event) => s.set({ layout: { ...s.layout, zen: event.target.checked } })} />
            Zen mode
          </label>
        </div>
      </Row>

      <Row label="Window">
        <Segmented options={windowIds} labels={windowLabels} value={s.windowPreset} onChange={(windowPreset) => s.set({ windowPreset })} />
      </Row>
    </aside>
  );
}
