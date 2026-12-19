import { describe, expect, it } from 'vitest';
import { isSafeHref, isSafeImageSrc, parseInline, parseMarkdown } from './parse';

describe('isSafeHref and isSafeImageSrc', () => {
  it('rejects dangerous protocols', () => {
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHref('data:text/html,<script>alert(1)</script>')).toBe(false);
  });

  it('allows safe links and relative paths', () => {
    expect(isSafeHref('https://zen.dev/docs')).toBe(true);
    expect(isSafeHref('http://localhost:3000')).toBe(true);
    expect(isSafeHref('mailto:dev@zen.editor')).toBe(true);
    expect(isSafeHref('./README.md')).toBe(true);
    expect(isSafeHref('../docs/PLAN.md')).toBe(true);
    expect(isSafeHref('features/outline/Breadcrumbs.tsx')).toBe(true);
  });

  it('allows safe data image URLs', () => {
    expect(isSafeImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isSafeImageSrc('data:text/html,bad')).toBe(false);
    expect(isSafeImageSrc('https://example.com/logo.png')).toBe(true);
  });
});

describe('parseInline', () => {
  it('parses inline code, bold, italic, strikethrough, links, and images', () => {
    const raw = 'Here is `code`, **bold**, *italic*, ~~deleted~~, [link](https://zen.dev), and ![icon](./icon.png)';
    const nodes = parseInline(raw);

    expect(nodes).toEqual([
      { t: 'text', text: 'Here is ' },
      { t: 'code', text: 'code' },
      { t: 'text', text: ', ' },
      { t: 'strong', children: [{ t: 'text', text: 'bold' }] },
      { t: 'text', text: ', ' },
      { t: 'em', children: [{ t: 'text', text: 'italic' }] },
      { t: 'text', text: ', ' },
      { t: 'del', children: [{ t: 'text', text: 'deleted' }] },
      { t: 'text', text: ', ' },
      { t: 'link', href: 'https://zen.dev', children: [{ t: 'text', text: 'link' }] },
      { t: 'text', text: ', and ' },
      { t: 'image', alt: 'icon', src: './icon.png' },
    ]);
  });
});

describe('parseMarkdown blocks', () => {
  it('parses headings and paragraphs', () => {
    const doc = '# Zen Editor\n\nA modern desktop editor.\n\n## Subheading';
    const blocks = parseMarkdown(doc);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toMatchObject({ t: 'heading', level: 1, inline: [{ t: 'text', text: 'Zen Editor' }] });
    expect(blocks[1]).toMatchObject({ t: 'p', inline: [{ t: 'text', text: 'A modern desktop editor.' }] });
    expect(blocks[2]).toMatchObject({ t: 'heading', level: 2, inline: [{ t: 'text', text: 'Subheading' }] });
  });

  it('parses fenced code blocks', () => {
    const doc = '```typescript\nconst x: number = 42;\n```';
    const blocks = parseMarkdown(doc);
    expect(blocks).toEqual([{ t: 'code', lang: 'typescript', text: 'const x: number = 42;' }]);
  });

  it('parses task list items', () => {
    const doc = '- [ ] Task 1\n- [x] Task 2 done\n- [X] Task 3 done\n- Normal item';
    const blocks = parseMarkdown(doc);
    expect(blocks).toHaveLength(1);
    const list = blocks[0]!;
    expect(list.t).toBe('list');
    if (list.t !== 'list') return;

    expect(list.items).toHaveLength(4);
    expect(list.items[0]?.checked).toBe(false);
    expect(list.items[1]?.checked).toBe(true);
    expect(list.items[2]?.checked).toBe(true);
    expect(list.items[3]?.checked).toBe(null);
  });

  it('parses GFM tables with column alignments', () => {
    const doc = [
      '| Feature | Status | Speed |',
      '| :--- | :---: | ---: |',
      '| Parser | Done | Fast |',
      '| Preview | Ready | 100ms |',
    ].join('\n');

    const blocks = parseMarkdown(doc);
    expect(blocks).toHaveLength(1);
    const table = blocks[0]!;
    expect(table.t).toBe('table');
    if (table.t !== 'table') return;

    expect(table.alignments).toEqual(['left', 'center', 'right']);
    expect(table.headers).toHaveLength(3);
    expect(table.headers[0]?.inline).toEqual([{ t: 'text', text: 'Feature' }]);
    expect(table.rows).toHaveLength(2);
    expect(table.rows[0]?.[0]?.inline).toEqual([{ t: 'text', text: 'Parser' }]);
    expect(table.rows[1]?.[2]?.inline).toEqual([{ t: 'text', text: '100ms' }]);
  });

  it('parses blockquotes and horizontal rules', () => {
    const doc = '> Note: this is a quote\n\n---';
    const blocks = parseMarkdown(doc);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]?.t).toBe('quote');
    expect(blocks[1]?.t).toBe('hr');
  });
});
