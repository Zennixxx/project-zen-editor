import { Braces, Keyboard, Plus, Rows3, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { executeCommand } from '../../commands/registry';
import { useSettings } from '../../store/settings';
import { useWorkspace } from '../../store/workspace';
import type { SettingsScope } from '../../theme/settings';
import { Checkbox, Input, ListRow, Segmented, Select, Toggle } from '../../ui';
import { AppearanceSection } from './AppearanceSection';
import {
  FALLBACK_SCHEMA_ITEMS,
  SETTING_CATEGORIES,
  isSettingModified,
  readSettingValue,
  type SettingCategory,
  type SettingItem,
} from './schema';
import { SettingRow } from './SettingRow';
import { SettingsJsonEditor } from './SettingsJsonEditor';

function GlobListEditor({
  value,
  onChange,
}: {
  value: Record<string, boolean>;
  onChange: (next: Record<string, boolean>) => void;
}) {
  const [newPattern, setNewPattern] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const entries = Object.entries(value);

  const handleToggle = (pattern: string, enabled: boolean) => {
    onChange({ ...value, [pattern]: enabled });
  };

  const handleRemove = (pattern: string) => {
    const next = { ...value };
    delete next[pattern];
    onChange(next);
  };

  const handleAdd = () => {
    if (!newPattern.trim()) return;
    onChange({ ...value, [newPattern.trim()]: true });
    setNewPattern('');
    setIsAdding(false);
  };

  return (
    <div className="flex max-w-md flex-col gap-1.5">
      {entries.map(([pattern, enabled]) => (
        <div key={pattern} className="flex items-center justify-between gap-2">
          <Checkbox checked={enabled} onChange={(e) => handleToggle(pattern, e.target.checked)} label={pattern} />
          <button
            type="button"
            onClick={() => handleRemove(pattern)}
            className="text-descriptionForeground hover:text-foreground text-xs"
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
      {isAdding ? (
        <div className="flex items-center gap-2 pt-1">
          <Input
            value={newPattern}
            onChange={(e) => setNewPattern(e.target.value)}
            placeholder="e.g. **/build"
            className="flex-1"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAdd();
              if (e.key === 'Escape') setIsAdding(false);
            }}
          />
          <button type="button" onClick={handleAdd} className="text-textLink-foreground text-xs">
            Add
          </button>
          <button
            type="button"
            onClick={() => setIsAdding(false)}
            className="text-descriptionForeground text-xs"
          >
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsAdding(true)}
          className="text-textLink-foreground hover:text-textLink-activeForeground flex items-center gap-1 text-xs"
        >
          <Plus size={12} /> Add Pattern
        </button>
      )}
    </div>
  );
}

export function SettingsView() {
  const [scope, setScope] = useState<SettingsScope>('user');
  const [viewMode, setViewMode] = useState<'ui' | 'json'>('ui');
  const [category, setCategory] = useState<SettingCategory>('Commonly Used');
  const [search, setSearch] = useState('');

  const hasFolder = Boolean(useWorkspace((s) => s.folder));
  const sources = useSettings((s) => s.sources);
  const setValue = useSettings((s) => (scope === 'workspace' ? s.setWorkspaceValue : s.setValue));

  const items = useMemo(() => {
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      return FALLBACK_SCHEMA_ITEMS.filter(
        (i) => i.title.toLowerCase().includes(q) || i.key.toLowerCase().includes(q) || i.description.toLowerCase().includes(q),
      );
    }
    return FALLBACK_SCHEMA_ITEMS.filter((i) => i.category === category);
  }, [category, search]);

  const handleReset = (item: SettingItem) => {
    setValue([item.key], undefined);
  };

  const renderControl = (item: SettingItem) => {
    const rawVal = readSettingValue(sources, scope, item.key);
    const val = rawVal !== undefined ? rawVal : item.default;

    if (item.type === 'boolean') {
      return (
        <Toggle
          checked={Boolean(val)}
          onChange={(e) => setValue([item.key], e.target.checked)}
        />
      );
    }

    if (item.type === 'number') {
      return (
        <Input
          type="number"
          min={item.min}
          max={item.max}
          value={typeof val === 'number' ? val : (item.default as number)}
          onChange={(e) => {
            const num = Number(e.target.value);
            if (!Number.isNaN(num)) setValue([item.key], num);
          }}
          className="w-28"
        />
      );
    }

    if (item.type === 'enum' && item.enum) {
      return (
        <Select
          className="w-56"
          value={String(val)}
          options={item.enum.map((opt) => ({ value: opt, label: opt }))}
          onChange={(next) => setValue([item.key], next)}
        />
      );
    }

    if (item.type === 'globList') {
      const dict = typeof val === 'object' && val !== null ? (val as Record<string, boolean>) : {};
      return (
        <GlobListEditor
          value={dict}
          onChange={(next) => setValue([item.key], next)}
        />
      );
    }

    return (
      <Input
        value={String(val ?? '')}
        onChange={(e) => setValue([item.key], e.target.value)}
        className="w-72"
      />
    );
  };

  return (
    <div className="bg-editor-background flex h-full flex-col">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-3 border-b px-5 pt-3 pb-2">
        <div className="flex flex-1 items-center gap-3">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search settings"
            leading={<Search size={14} />}
            className="max-w-md flex-1"
          />
          <Segmented
            value={scope}
            onChange={(s) => setScope(s as SettingsScope)}
            options={[
              { value: 'user', label: 'User' },
              { value: 'workspace', label: 'Workspace', disabled: !hasFolder },
            ]}
          />
        </div>
        <Segmented
          value={viewMode}
          onChange={(m) => setViewMode(m as 'ui' | 'json')}
          options={[
            { value: 'ui', label: <Rows3 size={13} />, title: 'Settings UI' },
            { value: 'json', label: <Braces size={13} />, title: 'settings.json' },
          ]}
        />
      </div>

      {/* Content Area */}
      {viewMode === 'json' ? (
        <SettingsJsonEditor scope={scope} />
      ) : (
        <div className="flex min-h-0 flex-1">
          {/* Navigation categories */}
          <nav className="w-48 shrink-0 overflow-auto border-r px-2 py-2">
            <div className="flex flex-col gap-0.5">
              {SETTING_CATEGORIES.map((cat) => (
                <ListRow
                  key={cat}
                  selected={cat === category && !search}
                  onClick={() => {
                    setCategory(cat);
                    setSearch('');
                  }}
                  className="rounded-md"
                >
                  {cat}
                </ListRow>
              ))}
            </div>

            <div className="mt-4 border-t pt-3">
              <button
                type="button"
                onClick={() => executeCommand('workbench.openKeybindings')}
                className="text-descriptionForeground hover:text-foreground flex w-full items-center gap-1.5 px-2 py-1 text-xs"
              >
                <Keyboard size={13} />
                Keyboard Shortcuts
              </button>
            </div>
          </nav>

          {/* Form */}
          <div className="min-w-0 flex-1 overflow-auto pr-6 pl-4 py-2">
            {category === 'Appearance' && !search ? (
              <AppearanceSection scope={scope} onOpenJson={() => setViewMode('json')} />
            ) : (
              <div className="flex flex-col gap-1">
                <h2 className="mt-1 mb-2 text-lg font-semibold">{search ? 'Search Results' : category}</h2>
                {items.length === 0 ? (
                  <p className="text-descriptionForeground text-xs">No settings found.</p>
                ) : (
                  items.map((item) => {
                    const modified = isSettingModified(sources, scope, item.key, item.default);
                    return (
                      <SettingRow
                        key={`${item.category}-${item.key}`}
                        title={item.title}
                        description={item.description}
                        modified={modified}
                        onReset={() => handleReset(item)}
                      >
                        {renderControl(item)}
                      </SettingRow>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
