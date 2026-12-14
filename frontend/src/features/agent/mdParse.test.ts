import { describe, expect, it } from 'vitest';
import { parseInline, parseMarkdown } from './mdParse';

describe('parseInline', () => {
  it('reads code, emphasis and links', () => {
    expect(parseInline('use `foo()` and **bold** or *soft* [docs](https://x.dev/a)')).toEqual([
      { t: 'text', text: 'use ' },
      { t: 'code', text: 'foo()' },
      { t: 'text', text: ' and ' },
      { t: 'strong', children: [{ t: 'text', text: 'bold' }] },
      { t: 'text', text: ' or ' },
      { t: 'em', children: [{ t: 'text', text: 'soft' }] },
      { t: 'text', text: ' ' },
      { t: 'link', href: 'https://x.dev/a', children: [{ t: 'text', text: 'docs' }] },
    ]);
  });

  it('keeps markup inside code literal and honours escapes', () => {
    expect(parseInline('`a **b**` \\*x\\*')).toEqual([
      { t: 'code', text: 'a **b**' },
      { t: 'text', text: ' *x*' },
    ]);
  });

  it('does not treat spaced asterisks or snake_case as emphasis', () => {
    expect(parseInline('2 * 3 * 4 and snake_case_name')).toEqual([{ t: 'text', text: '2 * 3 * 4 and snake_case_name' }]);
  });

  it('drops links that are not http, https or mailto', () => {
    expect(parseInline('[x](javascript:alert(1))')).not.toContainEqual(expect.objectContaining({ t: 'link' }));
    expect(parseInline('[x](file:///etc/passwd)')).not.toContainEqual(expect.objectContaining({ t: 'link' }));
    expect(parseInline('[mail](mailto:a@b.c)')).toEqual([{ t: 'link', href: 'mailto:a@b.c', children: [{ t: 'text', text: 'mail' }] }]);
  });

  it('links bare URLs without the trailing punctuation', () => {
    expect(parseInline('see https://a.dev/x.')).toEqual([
      { t: 'text', text: 'see ' },
      { t: 'link', href: 'https://a.dev/x', children: [{ t: 'text', text: 'https://a.dev/x' }] },
      { t: 'text', text: '.' },
    ]);
  });

  it('keeps raw HTML as text', () => {
    expect(parseInline('<img src=x onerror=alert(1)>')).toEqual([{ t: 'text', text: '<img src=x onerror=alert(1)>' }]);
  });
});

describe('parseMarkdown', () => {
  it('splits paragraphs and reads headings', () => {
    const blocks = parseMarkdown('# Title\n\nfirst line\nsecond line\n\nlast');
    expect(blocks.map((block) => block.t)).toEqual(['heading', 'p', 'p']);
    expect(blocks[0]).toMatchObject({ level: 1 });
  });

  it('reads a fenced code block with its language', () => {
    expect(parseMarkdown('text\n```python\nprint(1)\n\nprint(2)\n```\nafter')).toEqual([
      { t: 'p', inline: [{ t: 'text', text: 'text' }] },
      { t: 'code', lang: 'python', text: 'print(1)\n\nprint(2)' },
      { t: 'p', inline: [{ t: 'text', text: 'after' }] },
    ]);
  });

  it('treats an unclosed fence as code to the end, as while streaming', () => {
    expect(parseMarkdown('```ts\nconst a = 1;')).toEqual([{ t: 'code', lang: 'ts', text: 'const a = 1;' }]);
  });

  it('reads bullet and numbered lists with nesting', () => {
    const [list] = parseMarkdown('1. one\n2. two\n   - nested\n   - more\n3. three');
    expect(list).toMatchObject({ t: 'list', ordered: true, start: 1 });
    if (list?.t !== 'list') throw new Error('expected a list');
    expect(list.items).toHaveLength(3);
    expect(list.items[1]?.blocks.map((block) => block.t)).toEqual(['p', 'list']);
  });

  it('reads quotes and rules', () => {
    const blocks = parseMarkdown('> quoted\n> more\n\n---');
    expect(blocks.map((block) => block.t)).toEqual(['quote', 'hr']);
  });

  it('handles empty input', () => {
    expect(parseMarkdown('')).toEqual([]);
  });
});
