import { parseTree, type Node } from 'jsonc-parser';
import type { OutlineRange, OutlineSymbol, SymbolKindName } from './symbols';

interface LineIndex {
  lineStarts: number[];
  lineCount: number;
}

function buildLineIndex(text: string): LineIndex {
  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\n') {
      lineStarts.push(i + 1);
    }
  }
  return { lineStarts, lineCount: lineStarts.length };
}

function offsetToPosition(index: LineIndex, offset: number): { line: number; column: number } {
  let low = 0;
  let high = index.lineStarts.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const start = index.lineStarts[mid] ?? 0;
    if (start <= offset) {
      if (mid === index.lineStarts.length - 1 || (index.lineStarts[mid + 1] ?? 0) > offset) {
        return { line: mid + 1, column: offset - start + 1 };
      }
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return { line: 1, column: 1 };
}

// ----------------------------------------------------------------------------
// Markdown Headings
// ----------------------------------------------------------------------------

interface HeadingItem {
  level: number;
  name: string;
  line: number;
  col: number;
  endCol: number;
}

export function extractMarkdownSymbols(text: string): OutlineSymbol[] {
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  const headings: HeadingItem[] = [];

  const HEADING_RE = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  let inCodeBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const trimmed = line.trimStart();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const match = HEADING_RE.exec(line);
    if (match?.[1] && match[2]) {
      const level = match[1].length;
      const name = match[2].trim();
      const col = line.indexOf('#') + 1;
      headings.push({ level, name, line: i + 1, col, endCol: line.length + 1 });
    }
  }

  if (headings.length === 0) return [];

  interface HeadingNode extends OutlineSymbol {
    level: number;
  }

  const rootNodes: HeadingNode[] = [];
  const stack: HeadingNode[] = [];

  for (let i = 0; i < headings.length; i++) {
    const current = headings[i]!;
    // The symbol spans from its line until the next heading of <= level, or end of file
    let endLine = lines.length;
    for (let j = i + 1; j < headings.length; j++) {
      if (headings[j]!.level <= current.level) {
        endLine = Math.max(current.line, headings[j]!.line - 1);
        break;
      }
    }

    const range: OutlineRange = {
      startLine: current.line,
      startColumn: current.col,
      endLine,
      endColumn: (lines[endLine - 1] ?? '').length + 1,
    };

    const selectionRange: OutlineRange = {
      startLine: current.line,
      startColumn: current.col,
      endLine: current.line,
      endColumn: current.endCol,
    };

    const node: HeadingNode = {
      name: current.name,
      detail: `h${current.level}`,
      kind: 'string',
      range,
      selectionRange,
      children: [],
      level: current.level,
    };

    while (stack.length > 0 && stack.at(-1)!.level >= current.level) {
      stack.pop();
    }

    if (stack.length === 0) {
      rootNodes.push(node);
    } else {
      stack.at(-1)!.children.push(node);
    }
    stack.push(node);
  }

  return rootNodes;
}

// ----------------------------------------------------------------------------
// JSON / JSONC Symbols
// ----------------------------------------------------------------------------

export function extractJsonSymbols(text: string): OutlineSymbol[] {
  const tree = parseTree(text);
  if (!tree) return [];
  const index = buildLineIndex(text);

  function mapNodeToKind(valNode: Node | undefined): SymbolKindName {
    if (!valNode) return 'property';
    switch (valNode.type) {
      case 'object':
        return 'object';
      case 'array':
        return 'array';
      case 'string':
        return 'string';
      case 'number':
        return 'number';
      case 'boolean':
        return 'boolean';
      case 'null':
        return 'null';
      default:
        return 'property';
    }
  }

  function convertNode(node: Node): OutlineSymbol | null {
    if (node.type === 'property') {
      const keyNode = node.children?.[0];
      const valNode = node.children?.[1];
      if (!keyNode) return null;

      const keyName = String(keyNode.value ?? keyNode.children?.[0]?.value ?? 'key');
      const startPos = offsetToPosition(index, node.offset);
      const endPos = offsetToPosition(index, node.offset + node.length);
      const selStart = offsetToPosition(index, keyNode.offset);
      const selEnd = offsetToPosition(index, keyNode.offset + keyNode.length);

      let children: OutlineSymbol[] = [];
      if (valNode && valNode.type === 'object' && valNode.children) {
        children = valNode.children.map(convertNode).filter((x): x is OutlineSymbol => x !== null);
      } else if (valNode && valNode.type === 'array' && valNode.children) {
        children = valNode.children
          .map((item, i) => {
            if (item.type === 'object') {
              const itemStart = offsetToPosition(index, item.offset);
              const itemEnd = offsetToPosition(index, item.offset + item.length);
              return {
                name: `[${i}]`,
                kind: 'object' as SymbolKindName,
                range: { startLine: itemStart.line, startColumn: itemStart.column, endLine: itemEnd.line, endColumn: itemEnd.column },
                selectionRange: { startLine: itemStart.line, startColumn: itemStart.column, endLine: itemStart.line, endColumn: itemStart.column + 3 },
                children: (item.children ?? []).map(convertNode).filter((x): x is OutlineSymbol => x !== null),
              };
            }
            return null;
          })
          .filter((x): x is OutlineSymbol => x !== null);
      }

      return {
        name: keyName,
        kind: mapNodeToKind(valNode),
        range: { startLine: startPos.line, startColumn: startPos.column, endLine: endPos.line, endColumn: endPos.column },
        selectionRange: { startLine: selStart.line, startColumn: selStart.column, endLine: selEnd.line, endColumn: selEnd.column },
        children,
      };
    }
    return null;
  }

  if (tree.type === 'object' && tree.children) {
    return tree.children.map(convertNode).filter((x): x is OutlineSymbol => x !== null);
  }
  return [];
}

// ----------------------------------------------------------------------------
// Code (TS/JS, Go, Python, Rust, C#, etc.)
// ----------------------------------------------------------------------------

interface RawSymbol {
  name: string;
  kind: SymbolKindName;
  line: number;
  col: number;
  endLine: number;
  endCol: number;
  indent: number;
  detail?: string;
}

export function extractCodeSymbols(text: string, ext: string): OutlineSymbol[] {
  const lines = text.replaceAll('\r\n', '\n').split('\n');
  const isPython = ext === 'py';
  const isGo = ext === 'go';
  const isRust = ext === 'rs';

  const rawList: RawSymbol[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i] ?? '';
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*')) continue;

    const indent = rawLine.length - rawLine.trimStart().length;

    if (isPython) {
      const classMatch = /^\s*class\s+([A-Za-z0-9_]+)(?:\s*\([^)]*\))?\s*:/.exec(rawLine);
      if (classMatch?.[1]) {
        rawList.push({
          name: classMatch[1],
          kind: 'class',
          line: i + 1,
          col: indent + 1,
          endLine: i + 1,
          endCol: rawLine.length + 1,
          indent,
        });
        continue;
      }

      const fnMatch = /^\s*(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(/.exec(rawLine);
      if (fnMatch?.[1]) {
        rawList.push({
          name: fnMatch[1],
          kind: indent > 0 ? 'method' : 'function',
          line: i + 1,
          col: indent + 1,
          endLine: i + 1,
          endCol: rawLine.length + 1,
          indent,
        });
        continue;
      }
      continue;
    }

    if (isGo) {
      const structMatch = /^\s*type\s+([A-Za-z0-9_]+)\s+struct\b/.exec(rawLine);
      if (structMatch?.[1]) {
        rawList.push({ name: structMatch[1], kind: 'struct', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
        continue;
      }

      const ifaceMatch = /^\s*type\s+([A-Za-z0-9_]+)\s+interface\b/.exec(rawLine);
      if (ifaceMatch?.[1]) {
        rawList.push({ name: ifaceMatch[1], kind: 'interface', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
        continue;
      }

      const funcMatch = /^\s*func\s+(?:\(\s*[^)]+\s*\)\s*)?([A-Za-z0-9_]+)\s*\(/.exec(rawLine);
      if (funcMatch?.[1]) {
        const hasReceiver = /^\s*func\s+\(/.test(rawLine);
        rawList.push({ name: funcMatch[1], kind: hasReceiver ? 'method' : 'function', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
        continue;
      }
      continue;
    }

    if (isRust) {
      const structMatch = /^\s*(?:pub(?:\([^)]+\))?\s+)?struct\s+([A-Za-z0-9_]+)/.exec(rawLine);
      if (structMatch?.[1]) {
        rawList.push({ name: structMatch[1], kind: 'struct', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
        continue;
      }

      const enumMatch = /^\s*(?:pub(?:\([^)]+\))?\s+)?enum\s+([A-Za-z0-9_]+)/.exec(rawLine);
      if (enumMatch?.[1]) {
        rawList.push({ name: enumMatch[1], kind: 'enum', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
        continue;
      }

      const fnMatch = /^\s*(?:pub(?:\([^)]+\))?\s+)?(?:async\s+)?fn\s+([A-Za-z0-9_]+)\s*\(/.exec(rawLine);
      if (fnMatch?.[1]) {
        rawList.push({ name: fnMatch[1], kind: indent > 0 ? 'method' : 'function', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
        continue;
      }
      continue;
    }

    // Default: TS, JS, C#, Java, etc.
    const classMatch = /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_]+)/.exec(rawLine);
    if (classMatch?.[1]) {
      rawList.push({ name: classMatch[1], kind: 'class', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }

    const ifaceMatch = /^\s*(?:export\s+)?interface\s+([A-Za-z0-9_]+)/.exec(rawLine);
    if (ifaceMatch?.[1]) {
      rawList.push({ name: ifaceMatch[1], kind: 'interface', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }

    const typeMatch = /^\s*(?:export\s+)?type\s+([A-Za-z0-9_]+)\s*=/.exec(rawLine);
    if (typeMatch?.[1]) {
      rawList.push({ name: typeMatch[1], kind: 'typeParameter', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }

    const enumMatch = /^\s*(?:export\s+)?(?:const\s+)?enum\s+([A-Za-z0-9_]+)/.exec(rawLine);
    if (enumMatch?.[1]) {
      rawList.push({ name: enumMatch[1], kind: 'enum', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }

    const fnMatch = /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_]+)\s*\(/.exec(rawLine);
    if (fnMatch?.[1]) {
      rawList.push({ name: fnMatch[1], kind: 'function', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }

    const arrowFnMatch = /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z0-9_]+)\s*=>/.exec(rawLine);
    if (arrowFnMatch?.[1]) {
      rawList.push({ name: arrowFnMatch[1], kind: 'function', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }

    const constMatch = /^\s*(?:export\s+)?const\s+([A-Za-z0-9_]+)\b/.exec(rawLine);
    if (constMatch?.[1]) {
      rawList.push({ name: constMatch[1], kind: 'constant', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }

    const methodMatch = /^\s*(?:public|private|protected|static|async|readonly|override|\*)*\s*([A-Za-z0-9_]+)\s*\([^)]*\)\s*(?::\s*[^{]+)?\s*\{/.exec(rawLine);
    if (methodMatch?.[1] && !['if', 'for', 'while', 'switch', 'catch', 'constructor'].includes(methodMatch[1])) {
      rawList.push({ name: methodMatch[1], kind: 'method', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }
    if (/^\s*(?:public|private|protected\s+)?constructor\s*\(/.test(rawLine)) {
      rawList.push({ name: 'constructor', kind: 'constructor', line: i + 1, col: indent + 1, endLine: i + 1, endCol: rawLine.length + 1, indent });
      continue;
    }
  }

  // Calculate accurate ranges (from current item to line before next sibling/parent)
  const symbols: OutlineSymbol[] = [];
  interface NestItem {
    sym: OutlineSymbol;
    indent: number;
  }
  const stack: NestItem[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const raw = rawList[i]!;
    let endLine = lines.length;
    for (let j = i + 1; j < rawList.length; j++) {
      if (rawList[j]!.indent <= raw.indent) {
        endLine = Math.max(raw.line, rawList[j]!.line - 1);
        break;
      }
    }

    const sym: OutlineSymbol = {
      name: raw.name,
      kind: raw.kind,
      range: {
        startLine: raw.line,
        startColumn: raw.col,
        endLine,
        endColumn: (lines[endLine - 1] ?? '').length + 1,
      },
      selectionRange: {
        startLine: raw.line,
        startColumn: raw.col,
        endLine: raw.line,
        endColumn: raw.endCol,
      },
      children: [],
    };

    while (stack.length > 0 && stack.at(-1)!.indent >= raw.indent) {
      stack.pop();
    }

    if (stack.length === 0) {
      symbols.push(sym);
    } else {
      stack.at(-1)!.sym.children.push(sym);
    }
    stack.push({ sym, indent: raw.indent });
  }

  return symbols;
}

export function extractFallbackSymbols(path: string, text: string, languageId?: string): OutlineSymbol[] {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  const lang = (languageId ?? '').toLowerCase();

  if (ext === 'md' || ext === 'markdown' || ext === 'mdown' || ext === 'mkd' || lang === 'markdown') {
    return extractMarkdownSymbols(text);
  }

  if (ext === 'json' || ext === 'jsonc' || lang === 'json' || lang === 'jsonc') {
    return extractJsonSymbols(text);
  }

  return extractCodeSymbols(text, ext);
}
