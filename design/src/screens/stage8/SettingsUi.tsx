import { Braces, Rows3 } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { CodeView } from '../../app/CodeView';
import { SETTINGS_JSON_SAMPLE } from '../../mock/code';
import { Workbench } from '../../shell/Workbench';
import { Checkbox, Input, Segmented, Select, Toggle } from '../../ui';
import { SettingRow, SettingsShell } from './SettingsParts';

function ViewToggle({ value }: { value: 'ui' | 'json' }) {
  return (
    <Segmented
      value={value}
      onChange={(next) => {
        window.location.hash = `#/s8-1/${next}`;
      }}
      options={[
        { value: 'ui', label: <Rows3 size={13} />, title: 'Settings UI' },
        { value: 'json', label: <Braces size={13} />, title: 'settings.json' },
      ]}
    />
  );
}

function Form() {
  return (
    <>
      <h2 className="mt-1 mb-1 text-lg font-semibold">Text Editor</h2>
      <SettingRow title="Editor: Font Size" description="Controls the font size in pixels." modified>
        <Input type="number" defaultValue={14} className="w-24" />
      </SettingRow>
      <SettingRow title="Editor: Format On Save" description="Format a file on save with the active language server." modified>
        <Checkbox defaultChecked label="Enabled" />
      </SettingRow>
      <SettingRow title="Editor › Minimap: Enabled" description="Controls whether the minimap is shown.">
        <Toggle defaultChecked />
      </SettingRow>
      <SettingRow title="Files: Auto Save" description="Controls when dirty files are saved automatically.">
        <Select
          className="w-52"
          value="onFocusChange"
          options={['off', 'afterDelay', 'onFocusChange', 'onWindowChange'].map((value) => ({ value, label: value }))}
        />
      </SettingRow>
      <SettingRow title="Files: Exclude" description="Glob patterns hidden from the Explorer.">
        <div className="flex max-w-80 flex-col gap-1">
          <Input defaultValue="**/node_modules" />
          <Input defaultValue="**/.git" />
          <a className="text-textLink-foreground text-xs">Add Pattern</a>
        </div>
      </SettingRow>
    </>
  );
}

export function SettingsUi({ state }: ScreenProps) {
  const json = state === 'json';
  return (
    <Workbench
      panel={null}
      editors={[
        [
          {
            id: 'settings',
            title: json ? 'settings.json' : 'Settings',
            actions: 'editor',
            node: json ? (
              <div className="bg-editor-background flex h-full flex-col">
                <div className="flex shrink-0 justify-end px-3 pt-2">
                  <ViewToggle value="json" />
                </div>
                <div className="min-h-0 flex-1">
                  <CodeView code={SETTINGS_JSON_SAMPLE} lang="json" activeLine={4} indentGuides={2} />
                </div>
              </div>
            ) : (
              <SettingsShell active="Text Editor" header={<ViewToggle value="ui" />}>
                <Form />
              </SettingsShell>
            ),
          },
        ],
      ]}
    />
  );
}
