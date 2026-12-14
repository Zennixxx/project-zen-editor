/** A small Markdown parser for chat replies. It yields a tree that React renders; model output is never turned into HTML. */

export type Inline =
  { t: 'text'; text: string } | { t: 'code'; text: string } | { t: 'strong'; children: Inline[] } | { t: 'em'; children: Inline[] } | { t: 'link'; href: string; children: Inline[] };

export interface ListItem {
  blocks: Block[];
}

export type Block =
  | { t: 'p'; inline: Inline[] }
  | { t: 'heading'; level: number; inline: Inline[] }
  | { t: 'code'; lang: string; text: string }
  | { t: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'hr' };

const SAFE_HREF = /^(https?:\/\/|mailto:)/i;
const ESCAPABLE = /[\\`*_{}[\]()#+\-.!>~|<]/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`]*)[^`]*$/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const AUTOLINK = /^https?:\/\/[^\s<>]+/;

const indentOf = (line: string): number => line.length - line.trimStart().length;

function flushText(out: Inline[], text: string): string {
  if (text) out.push({ t: 'text', text });
  return '';
}

function closing(src: string, delimiter: string, from: number): number {
  let index = src.indexOf(delimiter, from);
  while (index >= 0) {
    // The content must be non-empty and must not end in a space.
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

    if (ch === '\\' && i + 1 < src.length && ESCAPABLE.test(src.charAt(i + 1))) {
      text += src.charAt(i + 1);
      i += 2;
      continue;
    }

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

    if ((ch === '*' || ch === '_') && !/^\s/.test(src.slice(i + 1, i + 2)) && (ch === '*' || !/\w/.test(src.charAt(i - 1)))) {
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

    if (ch === '[') {
      const match = /^\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/.exec(rest);
      if (match?.[1] && match[2]) {
        text = flushText(out, text);
        const label = parseInline(match[1]);
        // An unsafe target (javascript:, file:, …) keeps its label as plain text.
        if (SAFE_HREF.test(match[2])) out.push({ t: 'link', href: match[2], children: label });
        else out.push(...label);
        i += match[0].length;
        continue;
      }
    }

    if (ch === 'h' && !/\w/.test(src.charAt(i - 1))) {
      const url = AUTOLINK.exec(rest)?.[0].replace(/[.,;:!?'"]+$/, '');
      if (url) {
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

const startsBlock = (line: string): boolean => FENCE.test(line) || HEADING.test(line) || RULE.test(line) || QUOTE.test(line) || ITEM.test(line);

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
    const body = [match[3] ?? ''];
    i += 1;
    while (i < lines.length) {
      const line = lines[i] ?? '';
      if (line.trim() === '') {
        // A blank line stays inside the item only when indented content follows.
        const next = lines.slice(i + 1).find((candidate) => candidate.trim() !== '');
        if (next === undefined || indentOf(next) <= base) break;
        body.push('');
      } else if (indentOf(line) > base) {
        body.push(line.slice(Math.min(indentOf(line), base + 2)));
      } else if (startsBlock(line) || body.at(-1) === '') {
        break;
      } else {
        body.push(line.trim());
      }
      i += 1;
    }
    items.push({ blocks: parseBlocks(body) });
    while (i < lines.length && lines[i]?.trim() === '' && ITEM.test(lines.slice(i).find((line) => line.trim() !== '') ?? '')) i += 1;
  }
  return [{ t: 'list', ordered, start, items }, i];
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

    const fence = FENCE.exec(line);
    if (fence?.[1]) {
      const marker = fence[1];
      const body: string[] = [];
      i += 1;
      // An unclosed fence runs to the end, which is what a reply that is still streaming looks like.
      while (i < lines.length && !new RegExp(`^\\s{0,3}${marker.charAt(0)}{${marker.length},}\\s*$`).test(lines[i] ?? '')) {
        body.push(lines[i] ?? '');
        i += 1;
      }
      i += 1;
      blocks.push({ t: 'code', lang: fence[2] ?? '', text: body.join('\n') });
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ t: 'heading', level: heading[1]?.length ?? 1, inline: parseInline(heading[2] ?? '') });
      i += 1;
      continue;
    }

    if (RULE.test(line)) {
      blocks.push({ t: 'hr' });
      i += 1;
      continue;
    }

    if (QUOTE.test(line)) {
      const body: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i] ?? '')) {
        body.push(QUOTE.exec(lines[i] ?? '')?.[1] ?? '');
        i += 1;
      }
      blocks.push({ t: 'quote', blocks: parseBlocks(body) });
      continue;
    }

    if (ITEM.test(line)) {
      const [list, next] = parseList(lines, i);
      blocks.push(list);
      i = next;
      continue;
    }

    const body = [line];
    i += 1;
    while (i < lines.length && (lines[i] ?? '').trim() !== '' && !startsBlock(lines[i] ?? '')) {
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
