import { Check, Copy } from 'lucide-react';
import { memo, useEffect, useMemo, useState, type ReactNode } from 'react';
import { copyText } from '../../services/files';
import { openLink } from '../../services/terminal';
import { highlight } from './highlight';
import { parseMarkdown, type Block, type Inline } from './mdParse';

const MONO = { fontFamily: 'var(--zen-font-code)' };
const HIGHLIGHT_DELAY_MS = 120;
const COPIED_MS = 1500;

export function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code className="bg-chat-codeBackground rounded px-1 py-px text-[0.92em]" style={MONO}>
      {children}
    </code>
  );
}

export function CodeBlock({ lang, text }: { lang: string; text: string }) {
  const [colored, setColored] = useState<ReactNode>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let current = true;
    // The text changes with every streamed delta, so highlighting waits for a pause.
    const timer = window.setTimeout(() => {
      highlight(text, lang)
        .then((nodes) => current && setColored(nodes))
        .catch(() => current && setColored(null));
    }, HIGHLIGHT_DELAY_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [text, lang]);

  const copy = () => {
    void copyText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPIED_MS);
    });
  };

  return (
    <div className="group/code relative mt-2">
      <pre className="bg-chat-codeBackground border-chat-codeBorder overflow-auto rounded border p-2 text-[12px]" style={MONO}>
        {colored ?? text}
      </pre>
      <button
        type="button"
        title="Copy"
        aria-label="Copy code"
        onClick={copy}
        className="bg-chat-codeBackground text-descriptionForeground hover:text-foreground absolute top-1 right-1 hidden size-6 items-center justify-center rounded group-hover/code:flex"
      >
        {copied ? <Check size={13} /> : <Copy size={13} />}
      </button>
    </div>
  );
}

function renderInline(nodes: Inline[]): ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.t) {
      case 'text':
        return node.text;
      case 'code':
        return <InlineCode key={i}>{node.text}</InlineCode>;
      case 'strong':
        return <strong key={i}>{renderInline(node.children)}</strong>;
      case 'em':
        return <em key={i}>{renderInline(node.children)}</em>;
      case 'link':
        return (
          <a
            key={i}
            href={node.href}
            title={node.href}
            className="text-textLink-foreground hover:text-textLink-activeForeground cursor-pointer underline"
            onClick={(event) => {
              event.preventDefault();
              openLink(node.href);
            }}
          >
            {renderInline(node.children)}
          </a>
        );
    }
  });
}

const HEADING_CLASS = ['text-base', 'text-[15px]', 'text-sm', 'text-sm', 'text-xs', 'text-xs'];

function renderBlocks(blocks: Block[]): ReactNode[] {
  return blocks.map((block, i) => {
    switch (block.t) {
      case 'p':
        return (
          <p key={i} className="whitespace-pre-wrap">
            {renderInline(block.inline)}
          </p>
        );
      case 'heading':
        return (
          <div key={i} role="heading" aria-level={block.level} className={`${HEADING_CLASS[block.level - 1] ?? ''} font-semibold`}>
            {renderInline(block.inline)}
          </div>
        );
      case 'code':
        return <CodeBlock key={i} lang={block.lang} text={block.text} />;
      case 'list': {
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List key={i} start={block.ordered ? block.start : undefined} className={`${block.ordered ? 'list-decimal' : 'list-disc'} flex flex-col gap-1 pl-5`}>
            {block.items.map((item, j) => (
              <li key={j} className="flex flex-col gap-1">
                {renderBlocks(item.blocks)}
              </li>
            ))}
          </List>
        );
      }
      case 'quote':
        return (
          <blockquote key={i} className="border-chat-thoughtBorder text-chat-thoughtForeground flex flex-col gap-2 border-l-2 pl-3">
            {renderBlocks(block.blocks)}
          </blockquote>
        );
      case 'hr':
        return <hr key={i} className="border-chat-toolBorder" />;
    }
  });
}

export const Markdown = memo(function Markdown({ text }: { text: string }) {
  const blocks = useMemo(() => parseMarkdown(text), [text]);
  return <div className="flex flex-col gap-2">{renderBlocks(blocks)}</div>;
});
