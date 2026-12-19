export type Inline =
  | { t: 'text'; text: string }
  | { t: 'code'; text: string }
  | { t: 'strong'; children: Inline[] }
  | { t: 'em'; children: Inline[] }
  | { t: 'del'; children: Inline[] }
  | { t: 'link'; href: string; children: Inline[] }
  | { t: 'image'; alt: string; src: string };

export type TableAlign = 'left' | 'center' | 'right' | null;

export interface TableCell {
  inline: Inline[];
}

export interface ListItem {
  checked?: boolean | null;
  blocks: Block[];
}

export type Block =
  | { t: 'p'; inline: Inline[] }
  | { t: 'heading'; level: number; inline: Inline[] }
  | { t: 'code'; lang: string; text: string }
  | { t: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'table'; headers: TableCell[]; rows: TableCell[][]; alignments: TableAlign[] }
  | { t: 'hr' };

const ESCAPABLE = /[\\`*_{}[\]()#+\-.!>~|<]/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const AUTOLINK = /^https?:\/\/[^\s<>]+/;
const TASK_BOX = /^\[([ xX])\]\s+(.*)$/;

export function isSafeHref(href: string): boolean {
  const trimmed = href.trim();
  if (!trimmed) return false;
  if (/^(javascript|vbscript):/i.test(trimmed)) return false;
  if (/^data:/i.test(trimmed)) return false;
  return true;
}

export function isSafeImageSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (/^(javascript|vbscript):/i.test(trimmed)) return false;
  if (/^data:/i.test(trimmed)) {
    return /^data:image\/(png|jpe?g|gif|webp|svg\+xml|bmp|avif);base64,/i.test(trimmed);
  }
  return true;
}

const indentOf = (line: string): number => line.length - line.trimStart().length;

function flushText(out: Inline[], text: string): string {
  if (text) out.push({ t: 'text', text });
  return '';
}

function closing(src: string, delimiter: string, from: number): number {
  let index = src.indexOf(delimiter, from);
  while (index >= 0) {
    if (index > from && !/\s/.test(src.charAt(index - 1))) return index;
    index = src.indexOf(delimiter, index + 1);
  }
  return -1;
}

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let text = '';
  let i = 0;

  while (i < src.length) {
    const ch = src.charAt(i);
    const rest = src.slice(i);

    // Escaped character
    if (ch === '\\' && i + 1 < src.length && ESCAPABLE.test(src.charAt(i + 1))) {
      text += src.charAt(i + 1);
      i += 2;
      continue;
    }

    // Inline code
    if (ch === '`') {
      const run = /^`+/.exec(rest)?.[0] ?? '`';
      const end = src.indexOf(run, i + run.length);
      if (end > i + run.length) {
        text = flushText(out, text);
        out.push({ t: 'code', text: src.slice(i + run.length, end).replace(/^ (.*[^ ].*) $/, '$1') });
        i = end + run.length;
        continue;
      }
      text += run;
      i += run.length;
      continue;
    }

    // Image: ![alt](src)
    if (ch === '!' && rest.startsWith('![')) {
      const match = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/.exec(rest);
      if (match) {
        const alt = match[1] ?? '';
        const rawSrc = match[2] ?? '';
        if (isSafeImageSrc(rawSrc)) {
          text = flushText(out, text);
          out.push({ t: 'image', alt, src: rawSrc });
          i += match[0].length;
          continue;
        }
      }
    }

    // Strikethrough: ~~text~~
    if (ch === '~' && rest.startsWith('~~')) {
      const end = closing(src, '~~', i + 2);
      if (end > i + 2) {
        text = flushText(out, text);
        out.push({ t: 'del', children: parseInline(src.slice(i + 2, end)) });
        i = end + 2;
        continue;
      }
    }

    // Bold / Italic (* or _)
    if ((ch === '*' || ch === '_') && !/^\s/.test(src.slice(i + 1, i + 2)) && (ch === '*' || !/\w/.test(src.charAt(i - 1)))) {
      // Check for triple (bold + italic)
      if (src.startsWith(ch + ch + ch, i)) {
        const triple = ch + ch + ch;
        const end = closing(src, triple, i + 3);
        if (end > i + 3) {
          text = flushText(out, text);
          out.push({ t: 'strong', children: [{ t: 'em', children: parseInline(src.slice(i + 3, end)) }] });
          i = end + 3;
          continue;
        }
      }

      const delimiter = src.startsWith(ch + ch, i) ? ch + ch : ch;
      const end = closing(src, delimiter, i + delimiter.length);
      const afterWord = ch === '_' && end >= 0 && /\w/.test(src.charAt(end + delimiter.length));
      if (end >= 0 && !afterWord) {
        text = flushText(out, text);
        const children = parseInline(src.slice(i + delimiter.length, end));
        out.push(delimiter.length === 2 ? { t: 'strong', children } : { t: 'em', children });
        i = end + delimiter.length;
        continue;
      }
    }

    // Link: [label](href)
    if (ch === '[') {
      const match = /^\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/.exec(rest);
      if (match?.[1] && match[2]) {
        text = flushText(out, text);
        const label = parseInline(match[1]);
        if (isSafeHref(match[2])) {
          out.push({ t: 'link', href: match[2], children: label });
        } else {
          out.push(...label);
        }
        i += match[0].length;
        continue;
      }
    }

    // Autolink: https://...
    if ((ch === 'h' || ch === 'm') && !/\w/.test(src.charAt(i - 1))) {
      const url = AUTOLINK.exec(rest)?.[0].replace(/[.,;:!?'"]+$/, '');
      if (url && isSafeHref(url)) {
        text = flushText(out, text);
        out.push({ t: 'link', href: url, children: [{ t: 'text', text: url }] });
        i += url.length;
        continue;
      }
    }

    text += ch;
    i += 1;
  }
  flushText(out, text);
  return out;
}

function splitTableRow(rowStr: string): string[] {
  let cleaned = rowStr.trim();
  if (cleaned.startsWith('|')) cleaned = cleaned.slice(1);
  if (cleaned.endsWith('|')) cleaned = cleaned.slice(0, -1);
  return cleaned.split('|').map((col) => col.trim());
}

function parseTableAlign(cell: string): TableAlign {
  const c = cell.trim();
  const left = c.startsWith(':');
  const right = c.endsWith(':');
  if (left && right) return 'center';
  if (right) return 'right';
  if (left) return 'left';
  return null;
}

export function isTableDelimiter(line: string): boolean {
  if (!line || !line.includes('-') || !line.includes('|')) return false;
  const cols = splitTableRow(line);
  if (cols.length === 0) return false;
  for (const col of cols) {
    if (!/^:?-+:?$/.test(col)) return false;
  }
  return true;
}

function isTableStart(lines: string[], i: number): boolean {
  const line = lines[i];
  const next = lines[i + 1];
  if (!line || !next) return false;
  return line.includes('|') && isTableDelimiter(next);
}

const startsBlock = (lines: string[], i: number): boolean => {
  const line = lines[i] ?? '';
  return (
    FENCE.test(line) ||
    HEADING.test(line) ||
    RULE.test(line) ||
    QUOTE.test(line) ||
    ITEM.test(line) ||
    isTableStart(lines, i)
  );
};

function parseList(lines: string[], from: number): [Block, number] {
  const first = ITEM.exec(lines[from] ?? '');
  const base = first?.[1]?.length ?? 0;
  const ordered = /\d/.test(first?.[2] ?? '');
  const start = ordered ? Number.parseInt(first?.[2] ?? '1', 10) : 1;
  const items: ListItem[] = [];
  let i = from;

  while (i < lines.length) {
    const match = ITEM.exec(lines[i] ?? '');
    if (!match || (match[1]?.length ?? 0) !== base || /\d/.test(match[2] ?? '') !== ordered) break;

    let itemRawText = match[3] ?? '';
    let checked: boolean | null = null;

    const taskMatch = TASK_BOX.exec(itemRawText);
    if (taskMatch) {
      checked = taskMatch[1]!.toLowerCase() === 'x';
      itemRawText = taskMatch[2]!;
    }

    const body = [itemRawText];
    i += 1;

    while (i < lines.length) {
      const line = lines[i] ?? '';
      if (line.trim() === '') {
        const next = lines.slice(i + 1).find((candidate) => candidate.trim() !== '');
        if (next === undefined || indentOf(next) <= base) break;
        body.push('');
      } else if (indentOf(line) > base) {
        body.push(line.slice(Math.min(indentOf(line), base + 2)));
      } else if (startsBlock(lines, i) || body.at(-1) === '') {
        break;
      } else {
        body.push(line.trim());
      }
      i += 1;
    }

    items.push({ checked, blocks: parseBlocks(body) });
    while (i < lines.length && lines[i]?.trim() === '' && ITEM.test(lines.slice(i).find((l) => l.trim() !== '') ?? '')) i += 1;
  }

  return [{ t: 'list', ordered, start, items }, i];
}

function parseTable(lines: string[], from: number): [Block | null, number] {
  const headerLine = lines[from] ?? '';
  const delimLine = lines[from + 1] ?? '';

  if (!headerLine.includes('|') || !isTableDelimiter(delimLine)) {
    return [null, from];
  }

  const rawHeaders = splitTableRow(headerLine);
  const rawDelims = splitTableRow(delimLine);
  const alignments = rawDelims.map(parseTableAlign);

  const headers: TableCell[] = rawHeaders.map((h) => ({ inline: parseInline(h) }));
  const rows: TableCell[][] = [];

  let i = from + 2;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!line.trim() || !line.includes('|')) break;
    const cols = splitTableRow(line);
    const row: TableCell[] = [];
    for (let c = 0; c < headers.length; c++) {
      row.push({ inline: parseInline(cols[c] ?? '') });
    }
    rows.push(row);
    i += 1;
  }

  return [{ t: 'table', headers, rows, alignments }, i];
}

export function parseBlocks(lines: string[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // Code fence
    const fence = FENCE.exec(line);
    if (fence?.[1]) {
      const marker = fence[1];
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !new RegExp(`^\\s{0,3}${marker.charAt(0)}{${marker.length},}\\s*$`).test(lines[i] ?? '')) {
        body.push(lines[i] ?? '');
        i += 1;
      }
      i += 1;
      blocks.push({ t: 'code', lang: fence[2] ?? '', text: body.join('\n') });
      continue;
    }

    // Heading
    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ t: 'heading', level: heading[1]?.length ?? 1, inline: parseInline(heading[2] ?? '') });
      i += 1;
      continue;
    }

    // Horizontal rule
    if (RULE.test(line)) {
      blocks.push({ t: 'hr' });
      i += 1;
      continue;
    }

    // Blockquote
    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i] ?? '')) {
        body.push(QUOTE.exec(lines[i] ?? '')?.[1] ?? '');
        i += 1;
      }
      blocks.push({ t: 'quote', blocks: parseBlocks(body) });
      continue;
    }

    // GFM Table
    if (isTableStart(lines, i)) {
      const [tableBlock, nextIdx] = parseTable(lines, i);
      if (tableBlock) {
        blocks.push(tableBlock);
        i = nextIdx;
        continue;
      }
    }

    // List item
    if (ITEM.test(line)) {
      const [list, next] = parseList(lines, i);
      blocks.push(list);
      i = next;
      continue;
    }

    // Paragraph
    const body = [line];
    i += 1;
    while (i < lines.length && (lines[i] ?? '').trim() !== '' && !startsBlock(lines, i)) {
      body.push(lines[i] ?? '');
      i += 1;
    }
    blocks.push({ t: 'p', inline: parseInline(body.map((text) => text.trim()).join('\n')) });
  }

  return blocks;
}

export function parseMarkdown(source: string): Block[] {
  return parseBlocks(source.replaceAll('\r\n', '\n').split('\n'));
}
