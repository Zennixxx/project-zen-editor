import { parse } from 'jsonc-parser';
import type { SettingsScope, SettingsSources } from '../../theme/settings';

export type SettingType = 'string' | 'number' | 'boolean' | 'enum' | 'globList';

export interface SettingItem {
  key: string;
  title: string;
  description: string;
  type: SettingType;
  category: string;
  default: unknown;
  enum?: string[];
  min?: number;
  max?: number;
}

export const SETTING_CATEGORIES = [
  'Commonly Used',
  'Text Editor',
  'Workbench',
  'Appearance',
  'Terminal',
  'Git',
  'Python',
  'C#',
  'Agent',
] as const;

export type SettingCategory = (typeof SETTING_CATEGORIES)[number];

export const FALLBACK_SCHEMA_ITEMS: SettingItem[] = [
  // Commonly Used
  {
    key: 'editor.fontSize',
    title: 'Editor: Font Size',
    description: 'Controls the font size in pixels.',
    type: 'number',
    category: 'Commonly Used',
    default: 14,
    min: 9,
    max: 40,
  },
  {
    key: 'files.autoSave',
    title: 'Files: Auto Save',
    description: 'Controls when dirty files are saved automatically.',
    type: 'enum',
    category: 'Commonly Used',
    default: 'off',
    enum: ['off', 'afterDelay', 'onFocusChange', 'onWindowChange'],
  },
  {
    key: 'editor.tabSize',
    title: 'Editor: Tab Size',
    description: 'The number of spaces a tab is equal to.',
    type: 'number',
    category: 'Commonly Used',
    default: 4,
    min: 1,
    max: 8,
  },
  {
    key: 'editor.wordWrap',
    title: 'Editor: Word Wrap',
    description: 'Controls how lines should wrap.',
    type: 'enum',
    category: 'Commonly Used',
    default: 'off',
    enum: ['off', 'on', 'wordWrapColumn', 'bounded'],
  },
  {
    key: 'editor.fontLigatures',
    title: 'Editor: Font Ligatures',
    description: 'Enables JetBrains Mono ligatures in code.',
    type: 'boolean',
    category: 'Commonly Used',
    default: true,
  },
  {
    key: 'files.exclude',
    title: 'Files: Exclude',
    description: 'Glob patterns hidden from the Explorer.',
    type: 'globList',
    category: 'Commonly Used',
    default: {
      '**/.git': true,
      '**/.svn': true,
      '**/.hg': true,
      '**/CVS': true,
      '**/.DS_Store': true,
      '**/Thumbs.db': true,
    },
  },

  // Text Editor
  {
    key: 'editor.fontSize',
    title: 'Editor: Font Size',
    description: 'Controls the font size in pixels.',
    type: 'number',
    category: 'Text Editor',
    default: 14,
    min: 9,
    max: 40,
  },
  {
    key: 'editor.tabSize',
    title: 'Editor: Tab Size',
    description: 'The number of spaces a tab is equal to.',
    type: 'number',
    category: 'Text Editor',
    default: 4,
    min: 1,
    max: 8,
  },
  {
    key: 'editor.insertSpaces',
    title: 'Editor: Insert Spaces',
    description: 'Insert spaces when pressing Tab.',
    type: 'boolean',
    category: 'Text Editor',
    default: true,
  },
  {
    key: 'editor.wordWrap',
    title: 'Editor: Word Wrap',
    description: 'Controls how lines should wrap.',
    type: 'enum',
    category: 'Text Editor',
    default: 'off',
    enum: ['off', 'on', 'wordWrapColumn', 'bounded'],
  },
  {
    key: 'editor.fontLigatures',
    title: 'Editor: Font Ligatures',
    description: 'Enables JetBrains Mono ligatures in code.',
    type: 'boolean',
    category: 'Text Editor',
    default: true,
  },
  {
    key: 'editor.minimap.enabled',
    title: 'Editor › Minimap: Enabled',
    description: 'Controls whether the minimap is shown.',
    type: 'boolean',
    category: 'Text Editor',
    default: true,
  },
  {
    key: 'editor.minimap.side',
    title: 'Editor › Minimap: Side',
    description: 'Controls the side where the minimap is rendered.',
    type: 'enum',
    category: 'Text Editor',
    default: 'right',
    enum: ['left', 'right'],
  },
  {
    key: 'editor.minimap.scale',
    title: 'Editor › Minimap: Scale',
    description: 'Scale of content drawn in the minimap.',
    type: 'enum',
    category: 'Text Editor',
    default: '1',
    enum: ['1', '2', '3'],
  },
  {
    key: 'editor.minimap.renderCharacters',
    title: 'Editor › Minimap: Render Characters',
    description: 'Render actual characters on a line as opposed to color blocks.',
    type: 'boolean',
    category: 'Text Editor',
    default: false,
  },
  {
    key: 'editor.minimap.maxColumn',
    title: 'Editor › Minimap: Max Column',
    description: 'Limit the width of the minimap to render at most a certain number of columns.',
    type: 'number',
    category: 'Text Editor',
    default: 120,
    min: 40,
    max: 200,
  },
  {
    key: 'breadcrumbs.enabled',
    title: 'Breadcrumbs: Enabled',
    description: 'Enable or disable breadcrumbs navigation bar.',
    type: 'boolean',
    category: 'Text Editor',
    default: true,
  },
  {
    key: 'files.autoSave',
    title: 'Files: Auto Save',
    description: 'Controls when dirty files are saved automatically.',
    type: 'enum',
    category: 'Text Editor',
    default: 'off',
    enum: ['off', 'afterDelay', 'onFocusChange', 'onWindowChange'],
  },
  {
    key: 'files.autoSaveDelay',
    title: 'Files: Auto Save Delay',
    description: 'Controls the delay in milliseconds after which a dirty file is saved automatically.',
    type: 'number',
    category: 'Text Editor',
    default: 1000,
    min: 0,
    max: 10000,
  },
  {
    key: 'files.exclude',
    title: 'Files: Exclude',
    description: 'Glob patterns hidden from the Explorer.',
    type: 'globList',
    category: 'Text Editor',
    default: {
      '**/.git': true,
      '**/.svn': true,
      '**/.hg': true,
      '**/CVS': true,
      '**/.DS_Store': true,
      '**/Thumbs.db': true,
    },
  },

  // Workbench
  {
    key: 'workbench.colorTheme',
    title: 'Workbench: Color Theme',
    description: 'Specifies the color theme used in the workbench.',
    type: 'string',
    category: 'Workbench',
    default: 'Zen Dark',
  },
  {
    key: 'workbench.accentColor',
    title: 'Workbench: Accent Color',
    description: 'Generates focus, selection, button and link colors.',
    type: 'string',
    category: 'Workbench',
    default: '#4c8dff',
  },
  {
    key: 'window.uiFontSize',
    title: 'Window: UI Font Size',
    description: 'Controls the size of workbench text.',
    type: 'number',
    category: 'Workbench',
    default: 13,
    min: 10,
    max: 24,
  },

  // Terminal
  {
    key: 'terminal.defaultShell',
    title: 'Terminal: Default Shell',
    description: 'Shell executable ID used by new terminals; leave empty for auto-detection.',
    type: 'string',
    category: 'Terminal',
    default: '',
  },

  // Git
  {
    key: 'git.enabled',
    title: 'Git: Enabled',
    description: 'Whether git integration is enabled.',
    type: 'boolean',
    category: 'Git',
    default: true,
  },
  {
    key: 'git.autorefresh',
    title: 'Git: Auto Refresh',
    description: 'Whether auto refreshing is enabled.',
    type: 'boolean',
    category: 'Git',
    default: true,
  },

  // Python
  {
    key: 'python.defaultInterpreterPath',
    title: 'Python: Default Interpreter Path',
    description: 'Path to Python executable or environment.',
    type: 'string',
    category: 'Python',
    default: 'python',
  },

  // C#
  {
    key: 'dotnet.defaultTargetFramework',
    title: 'C#: Default Target Framework',
    description: 'Target framework moniker for new C# projects.',
    type: 'string',
    category: 'C#',
    default: 'net8.0',
  },

  // Agent
  {
    key: 'agent.model',
    title: 'Agent: Model',
    description: 'AI model used for Zen Agent suggestions and chat.',
    type: 'string',
    category: 'Agent',
    default: 'auto',
  },
  {
    key: 'agent.temperature',
    title: 'Agent: Temperature',
    description: 'Sampling temperature for agent generation.',
    type: 'number',
    category: 'Agent',
    default: 0.2,
    min: 0,
    max: 1,
  },
];

function parseJsoncObject(text: string): Record<string, unknown> {
  try {
    const val: unknown = parse(text, [], { allowTrailingComma: true });
    return typeof val === 'object' && val !== null && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Reads a setting value from the given scope source JSONC text. */
export function readSettingValue(sources: SettingsSources, scope: SettingsScope, key: string): unknown {
  const obj = parseJsoncObject(sources[scope]);
  return obj[key];
}

/** Determines whether a setting is explicitly overridden in the specified scope. */
export function isSettingModified(sources: SettingsSources, scope: SettingsScope, key: string, defaultValue?: unknown): boolean {
  const obj = parseJsoncObject(sources[scope]);
  if (!(key in obj)) return false;
  if (defaultValue === undefined) return true;
  return JSON.stringify(obj[key]) !== JSON.stringify(defaultValue);
}

/** Parses raw JSON schema text from backend or returns built-in fallback items. */
export function parseSettingsSchema(schemaJson: string): SettingItem[] {
  if (!schemaJson || !schemaJson.trim()) {
    return FALLBACK_SCHEMA_ITEMS;
  }
  try {
    const parsed: unknown = JSON.parse(schemaJson);
    if (typeof parsed !== 'object' || parsed === null) return FALLBACK_SCHEMA_ITEMS;
    const properties = (parsed as { properties?: Record<string, { type?: string; description?: string; default?: unknown; enum?: string[] }> }).properties;
    if (!properties || typeof properties !== 'object') return FALLBACK_SCHEMA_ITEMS;

    const items: SettingItem[] = [];
    for (const [key, prop] of Object.entries(properties)) {
      const type: SettingType =
        prop.type === 'number' || prop.type === 'integer'
          ? 'number'
          : prop.type === 'boolean'
            ? 'boolean'
            : Array.isArray(prop.enum)
              ? 'enum'
              : 'string';

      const title = key
        .split('.')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(': ');

      items.push({
        key,
        title,
        description: prop.description ?? '',
        type,
        category: 'Text Editor',
        default: prop.default,
        enum: prop.enum,
      });
    }
    return items.length > 0 ? items : FALLBACK_SCHEMA_ITEMS;
  } catch {
    return FALLBACK_SCHEMA_ITEMS;
  }
}
