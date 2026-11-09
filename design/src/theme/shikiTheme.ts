import type { SyntaxColors } from './syntax';
import type { TokenMap } from './tokens';

export interface TextMateRule {
  scope: string[];
  settings: { foreground?: string; fontStyle?: string };
}

/** TextMate theme in the VS Code JSON shape; consumed by Shiki now and Monaco later. */
export interface ZenTextMateTheme {
  name: string;
  type: 'dark';
  colors: Record<string, string>;
  tokenColors: TextMateRule[];
}

const COLOR_KEYS = [
  'editor.background',
  'editor.foreground',
  'editor.lineHighlightBackground',
  'editor.selectionBackground',
  'editor.inactiveSelectionBackground',
  'editorLineNumber.foreground',
  'editorLineNumber.activeForeground',
  'editorCursor.foreground',
  'editorIndentGuide.background1',
  'editorIndentGuide.activeBackground1',
  'editorWhitespace.foreground',
  'editor.findMatchBackground',
  'editor.findMatchHighlightBackground',
] as const;

/** Scopes behind each `editor.tokenColorCustomizations` category. */
export const CATEGORY_SCOPES = {
  comments: ['comment', 'punctuation.definition.comment'],
  strings: ['string', 'string.quoted', 'string.template', 'markup.inline.raw'],
  keywords: ['keyword', 'keyword.control', 'keyword.operator.logical.python', 'keyword.operator.expression', 'keyword.operator.new', 'storage', 'storage.type', 'storage.modifier'],
  numbers: ['constant.numeric'],
  types: ['entity.name.type', 'entity.name.class', 'entity.other.inherited-class', 'support.class', 'support.type', 'storage.type.class'],
  functions: ['entity.name.function', 'support.function', 'meta.function-call', 'markup.heading'],
  variables: ['variable', 'variable.other', 'variable.parameter', 'meta.definition.variable', 'support.type.property-name', 'entity.name.tag.yaml'],
} as const;

export function buildTextMateTheme(name: string, tokens: TokenMap, c: SyntaxColors, extraRules: TextMateRule[] = []): ZenTextMateTheme {
  const rule = (scope: readonly string[], foreground: string, fontStyle?: string): TextMateRule => ({
    scope: [...scope],
    settings: fontStyle ? { foreground, fontStyle } : { foreground },
  });

  const colors: Record<string, string> = {};
  for (const key of COLOR_KEYS) colors[key] = tokens[key];

  return {
    name,
    type: 'dark',
    colors,
    tokenColors: [
      rule(CATEGORY_SCOPES.comments, c.comment, 'italic'),
      rule(['punctuation', 'meta.brace'], c.punctuation),
      rule(['keyword.operator', 'keyword.operator.assignment'], c.operator),
      rule(CATEGORY_SCOPES.keywords, c.keyword),
      rule(['variable.language', 'variable.parameter.function.language'], c.keyword, 'italic'),
      rule(CATEGORY_SCOPES.strings, c.string),
      rule(['constant.character.escape', 'string.regexp'], c.escape),
      rule(CATEGORY_SCOPES.numbers, c.number),
      rule(['constant', 'constant.language', 'support.constant'], c.constant),
      rule(CATEGORY_SCOPES.functions, c.function),
      rule(CATEGORY_SCOPES.types, c.type),
      rule(CATEGORY_SCOPES.variables, c.variable),
      rule(
        ['entity.name.function.decorator', 'punctuation.definition.decorator', 'meta.function.decorator', 'meta.annotation'],
        c.decorator,
      ),
      rule(['entity.name.tag', 'markup.bold', 'markup.italic'], c.keyword),
      rule(['entity.other.attribute-name'], c.function),
      rule(['invalid', 'invalid.illegal'], c.invalid),
      ...extraRules,
    ],
  };
}
