package settings

const settingsSchemaJSON = `{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "Zen Editor Settings",
  "type": "object",
  "properties": {
    "workbench.colorTheme": {
      "type": "string",
      "default": "Zen Dark",
      "description": "Specifies the color theme used in the workbench.",
      "x-category": "Appearance",
      "x-order": 1,
      "x-commonlyUsed": true
    },
    "workbench.accentColor": {
      "type": "string",
      "default": "#4c8dff",
      "description": "Specifies the accent color used in the workbench.",
      "x-category": "Appearance",
      "x-order": 2,
      "x-commonlyUsed": true
    },
    "window.uiFontSize": {
      "type": "integer",
      "enum": [12, 13, 14],
      "default": 13,
      "description": "Controls the font size of the workbench UI in pixels.",
      "x-category": "Appearance",
      "x-order": 3
    },
    "workbench.colorCustomizations": {
      "type": "object",
      "default": {},
      "description": "Overrides colors in the active color theme.",
      "x-category": "Appearance",
      "x-order": 4
    },
    "editor.tokenColorCustomizations": {
      "type": "object",
      "default": {},
      "description": "Overrides token colors and font style in the active color theme.",
      "x-category": "Appearance",
      "x-order": 5
    },
    "editor.fontSize": {
      "type": "integer",
      "enum": [13, 14, 15, 16],
      "default": 14,
      "description": "Controls the font size in pixels in the editor.",
      "x-category": "Text Editor",
      "x-order": 10,
      "x-commonlyUsed": true
    },
    "editor.fontLigatures": {
      "type": "boolean",
      "default": true,
      "description": "Controls whether font ligatures are enabled in the editor.",
      "x-category": "Text Editor",
      "x-order": 11
    },
    "editor.tabSize": {
      "type": "integer",
      "minimum": 1,
      "maximum": 8,
      "default": 4,
      "description": "The number of spaces a tab is equal to.",
      "x-category": "Text Editor",
      "x-order": 12,
      "x-commonlyUsed": true
    },
    "editor.insertSpaces": {
      "type": "boolean",
      "default": true,
      "description": "Insert spaces when pressing Tab.",
      "x-category": "Text Editor",
      "x-order": 13
    },
    "editor.wordWrap": {
      "type": "string",
      "enum": ["off", "on", "wordWrapColumn", "bounded"],
      "default": "off",
      "description": "Controls how lines should wrap.",
      "x-category": "Text Editor",
      "x-order": 14
    },
    "editor.minimap.enabled": {
      "type": "boolean",
      "default": true,
      "description": "Controls whether the minimap is shown.",
      "x-category": "Text Editor",
      "x-order": 15,
      "x-commonlyUsed": true
    },
    "editor.minimap.side": {
      "type": "string",
      "enum": ["right", "left"],
      "default": "right",
      "description": "Controls the side where the minimap is rendered.",
      "x-category": "Text Editor",
      "x-order": 16
    },
    "editor.minimap.scale": {
      "type": "integer",
      "enum": [1, 2, 3],
      "default": 1,
      "description": "Scale of content drawn in the minimap.",
      "x-category": "Text Editor",
      "x-order": 17
    },
    "editor.minimap.renderCharacters": {
      "type": "boolean",
      "default": false,
      "description": "Render the actual characters on a line as opposed to color blocks.",
      "x-category": "Text Editor",
      "x-order": 18
    },
    "editor.minimap.maxColumn": {
      "type": "integer",
      "minimum": 40,
      "maximum": 200,
      "default": 120,
      "description": "Limit the width of the minimap to render at most a certain number of columns.",
      "x-category": "Text Editor",
      "x-order": 19
    },
    "breadcrumbs.enabled": {
      "type": "boolean",
      "default": true,
      "description": "Enable or disable breadcrumbs navigation.",
      "x-category": "Workbench",
      "x-order": 20,
      "x-commonlyUsed": true
    },
    "files.autoSave": {
      "type": "string",
      "enum": ["off", "afterDelay", "onFocusChange", "onWindowChange"],
      "default": "off",
      "description": "Controls auto save of dirty editors.",
      "x-category": "Workbench",
      "x-order": 21,
      "x-commonlyUsed": true
    },
    "files.autoSaveDelay": {
      "type": "integer",
      "minimum": 100,
      "maximum": 60000,
      "default": 1000,
      "description": "Controls the delay in milliseconds after which a dirty editor is saved automatically.",
      "x-category": "Workbench",
      "x-order": 22
    },
    "files.exclude": {
      "type": "object",
      "additionalProperties": {
        "type": "boolean"
      },
      "default": {
        "**/.git": true,
        "**/.svn": true,
        "**/.hg": true,
        "**/CVS": true,
        "**/.DS_Store": true,
        "**/Thumbs.db": true
      },
      "description": "Configure glob patterns for excluding files and folders.",
      "x-category": "Workbench",
      "x-order": 23
    },
    "terminal.defaultShell": {
      "type": "string",
      "default": "",
      "description": "Default shell executable path for integrated terminals.",
      "x-category": "Terminal",
      "x-order": 30
    },
    "git.enabled": {
      "type": "boolean",
      "default": true,
      "description": "Whether git source control integration is enabled.",
      "x-category": "Git",
      "x-order": 40
    },
    "git.autofetch": {
      "type": "boolean",
      "default": false,
      "description": "When set to true, commits will automatically be fetched from the default remote.",
      "x-category": "Git",
      "x-order": 41
    },
    "python.defaultInterpreterPath": {
      "type": "string",
      "default": "",
      "description": "Path to the default Python interpreter.",
      "x-category": "Python",
      "x-order": 50
    },
    "csharp.omnisharp.enableRoslynAnalyzers": {
      "type": "boolean",
      "default": true,
      "description": "Whether Roslyn analyzers are enabled for C#.",
      "x-category": "C#",
      "x-order": 60
    },
    "agent.model": {
      "type": "string",
      "default": "",
      "description": "Model ID to use for the AI assistant agent.",
      "x-category": "Agent",
      "x-order": 70
    }
  }
}`

// Schema returns the JSON schema describing all Zen settings.
func (s *Service) Schema() string {
	return settingsSchemaJSON
}
