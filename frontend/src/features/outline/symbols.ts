import {
  Binary,
  Box,
  Boxes,
  Braces,
  Brackets,
  CaseSensitive,
  CircleOff,
  Divide,
  FileCode,
  Hash,
  Key,
  ListTree,
  Package,
  SquareFunction,
  ToggleLeft,
  Type,
  Variable,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export type SymbolKindName =
  | 'class'
  | 'method'
  | 'function'
  | 'property'
  | 'field'
  | 'constant'
  | 'variable'
  | 'interface'
  | 'enum'
  | 'struct'
  | 'module'
  | 'namespace'
  | 'constructor'
  | 'typeParameter'
  | 'key'
  | 'string'
  | 'number'
  | 'boolean'
  | 'array'
  | 'object'
  | 'null'
  | 'enumMember'
  | 'event'
  | 'operator'
  | 'file'
  | 'package';

export interface OutlineRange {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
}

export interface OutlineSymbol {
  name: string;
  detail?: string;
  kind: SymbolKindName;
  range: OutlineRange;
  selectionRange: OutlineRange;
  children: OutlineSymbol[];
}

export const SYMBOL_KIND_CLASS: Record<SymbolKindName, string> = {
  class: 'text-symbolIcon-classForeground',
  method: 'text-symbolIcon-methodForeground',
  function: 'text-symbolIcon-functionForeground',
  property: 'text-symbolIcon-propertyForeground',
  field: 'text-symbolIcon-fieldForeground',
  constant: 'text-symbolIcon-constantForeground',
  variable: 'text-symbolIcon-variableForeground',
  interface: 'text-symbolIcon-classForeground',
  enum: 'text-symbolIcon-classForeground',
  struct: 'text-symbolIcon-classForeground',
  module: 'text-symbolIcon-classForeground',
  namespace: 'text-symbolIcon-classForeground',
  constructor: 'text-symbolIcon-methodForeground',
  typeParameter: 'text-symbolIcon-classForeground',
  key: 'text-symbolIcon-propertyForeground',
  string: 'text-symbolIcon-constantForeground',
  number: 'text-symbolIcon-constantForeground',
  boolean: 'text-symbolIcon-constantForeground',
  array: 'text-symbolIcon-fieldForeground',
  object: 'text-symbolIcon-fieldForeground',
  null: 'text-symbolIcon-constantForeground',
  enumMember: 'text-symbolIcon-constantForeground',
  event: 'text-symbolIcon-propertyForeground',
  operator: 'text-symbolIcon-functionForeground',
  file: 'text-symbolIcon-fieldForeground',
  package: 'text-symbolIcon-classForeground',
};

export const SYMBOL_KIND_ICON: Record<SymbolKindName, LucideIcon> = {
  class: Box,
  method: SquareFunction,
  function: SquareFunction,
  property: Wrench,
  field: Variable,
  constant: Hash,
  variable: Variable,
  interface: Boxes,
  enum: ListTree,
  struct: Box,
  module: Package,
  namespace: Package,
  constructor: Wrench,
  typeParameter: CaseSensitive,
  key: Key,
  string: Type,
  number: Binary,
  boolean: ToggleLeft,
  array: Brackets,
  object: Braces,
  null: CircleOff,
  enumMember: Hash,
  event: Zap,
  operator: Divide,
  file: FileCode,
  package: Package,
};

const MONACO_KIND_MAP: Record<number, SymbolKindName> = {
  1: 'file',
  2: 'module',
  3: 'namespace',
  4: 'package',
  5: 'class',
  6: 'method',
  7: 'property',
  8: 'field',
  9: 'constructor',
  10: 'enum',
  11: 'interface',
  12: 'function',
  13: 'variable',
  14: 'constant',
  15: 'string',
  16: 'number',
  17: 'boolean',
  18: 'array',
  19: 'object',
  20: 'key',
  21: 'null',
  22: 'enumMember',
  23: 'struct',
  24: 'event',
  25: 'operator',
  26: 'typeParameter',
};

export interface MonacoRangeLike {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
}

export interface MonacoDocumentSymbolLike {
  name: string;
  detail?: string;
  kind: number | string;
  range: MonacoRangeLike;
  selectionRange?: MonacoRangeLike;
  children?: MonacoDocumentSymbolLike[];
}

export function symbolKindFromMonaco(kind: number | string): SymbolKindName {
  if (typeof kind === 'number') {
    return MONACO_KIND_MAP[kind] ?? 'variable';
  }
  const normalized = kind.toLowerCase() as SymbolKindName;
  return normalized in SYMBOL_KIND_CLASS ? normalized : 'variable';
}

function convertRange(range: MonacoRangeLike): OutlineRange {
  return {
    startLine: range.startLineNumber,
    startColumn: range.startColumn,
    endLine: range.endLineNumber,
    endColumn: range.endColumn,
  };
}

export function symbolFromMonaco(docSymbol: MonacoDocumentSymbolLike): OutlineSymbol {
  const range = convertRange(docSymbol.range);
  const selectionRange = docSymbol.selectionRange ? convertRange(docSymbol.selectionRange) : range;
  return {
    name: docSymbol.name,
    detail: docSymbol.detail || undefined,
    kind: symbolKindFromMonaco(docSymbol.kind),
    range,
    selectionRange,
    children: (docSymbol.children ?? []).map(symbolFromMonaco),
  };
}

export function rangeContains(range: OutlineRange, line: number, column: number): boolean {
  if (line < range.startLine || line > range.endLine) return false;
  if (line === range.startLine && column < range.startColumn) return false;
  if (line === range.endLine && column > range.endColumn) return false;
  return true;
}

export function symbolTrailAt(symbols: OutlineSymbol[], line: number, column: number): OutlineSymbol[] {
  for (const sym of symbols) {
    if (rangeContains(sym.range, line, column)) {
      const childTrail = symbolTrailAt(sym.children, line, column);
      return [sym, ...childTrail];
    }
  }
  return [];
}

export function findActiveSymbol(symbols: OutlineSymbol[], line: number, column: number): OutlineSymbol | null {
  const trail = symbolTrailAt(symbols, line, column);
  return trail.at(-1) ?? null;
}
