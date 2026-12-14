import type { ReactNode } from 'react';
import { startMonaco, type MonacoApi } from '../editor/loadMonaco';

const MAX_CACHE = 200;
const cache = new Map<string, ReactNode>();

function languageId(monaco: MonacoApi, name: string): string | null {
  const wanted = name.toLowerCase();
  if (!wanted) return null;
  const match = monaco.languages
    .getLanguages()
    .find((language) => language.id === wanted || language.aliases?.some((alias) => alias.toLowerCase() === wanted) || language.extensions?.includes(`.${wanted}`));
  return match?.id ?? null;
}

// Monaco's colorizer returns escaped markup made of spans and line breaks; rebuilding it as elements keeps it out of innerHTML.
function toNodes(markup: string): ReactNode[] {
  const root = new DOMParser().parseFromString(markup, 'text/html').body;
  const convert = (node: ChildNode, key: string): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node instanceof HTMLBRElement) return '\n';
    if (node instanceof HTMLSpanElement) {
      return (
        <span key={key} className={node.className}>
          {[...node.childNodes].map((child, i) => convert(child, `${key}.${i}`))}
        </span>
      );
    }
    return node.textContent;
  };
  return [...root.childNodes].map((node, i) => convert(node, String(i)));
}

/** Highlighted code, or null when the language is unknown or Monaco is unavailable. */
export async function highlight(text: string, lang: string): Promise<ReactNode> {
  const key = `${lang}\u0000${text}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const monaco = await startMonaco();
  const id = languageId(monaco, lang);
  if (!id) return null;
  const nodes = toNodes(await monaco.editor.colorize(text, id, { tabSize: 4 }));
  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
  cache.set(key, nodes);
  return nodes;
}
