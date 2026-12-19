import type { IDockviewPanelProps } from 'dockview-react';
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { openLink } from '../../services/terminal';
import { CodeBlock, InlineCode } from '../agent/Markdown';
import { ensureLoaded, modelOf, release, retain } from '../editor/documents';
import { openFile } from '../editor/editors';
import { parseMarkdown, type Block, type Inline, type ListItem, type TableAlign } from './parse';

export function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown|mdown|mkd)$/i.test(path);
}

function resolveRelativePath(baseFilePath: string, href: string): string {
  const isWindows = baseFilePath.includes('\\');
  const sep = isWindows ? '\\' : '/';
  const parts = baseFilePath.split(/[\\/]/);
  parts.pop(); // Remove file name, keep directory

  const hrefParts = href.split(/[\\/]/);
  for (const part of hrefParts) {
    if (part === '.' || part === '') continue;
    if (part === '..') {
      if (parts.length > 0) parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join(sep);
}

function handleLinkClick(basePath: string, href: string) {
  if (/^https?:\/\/|^mailto:/i.test(href)) {
    openLink(href);
    return;
  }
  if (href.startsWith('#')) {
    // Anchor link within same preview
    return;
  }
  // Local relative link
  const targetPath = resolveRelativePath(basePath, href);
  void openFile(targetPath);
}

function renderInline(nodes: Inline[], basePath: string): ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.t) {
      case 'text':
        return node.text;
      case 'code':
        return <InlineCode key={i}>{node.text}</InlineCode>;
      case 'strong':
        return <strong key={i}>{renderInline(node.children, basePath)}</strong>;
      case 'em':
        return <em key={i}>{renderInline(node.children, basePath)}</em>;
      case 'del':
        return <del key={i}>{renderInline(node.children, basePath)}</del>;
      case 'link':
        return (
          <a
            key={i}
            href={node.href}
            title={node.href}
            className="text-textLink-foreground hover:text-textLink-activeForeground cursor-pointer underline"
            onClick={(e) => {
              e.preventDefault();
              handleLinkClick(basePath, node.href);
            }}
          >
            {renderInline(node.children, basePath)}
          </a>
        );
      case 'image':
        return <img key={i} src={node.src} alt={node.alt} className="my-2 max-w-full rounded border border-panel-border" />;
    }
  });
}

const ALIGN_CLASS: Record<NonNullable<TableAlign>, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

function renderListItem(item: ListItem, index: number, basePath: string): ReactNode {
  if (item.checked !== null && item.checked !== undefined) {
    return (
      <li key={index} className="flex items-start gap-2">
        <input
          type="checkbox"
          checked={item.checked}
          readOnly
          className="mt-1 size-3.5 shrink-0 cursor-default rounded border-input-border accent-focusBorder"
        />
        <div className="flex-1">{renderBlocks(item.blocks, basePath)}</div>
      </li>
    );
  }

  return (
    <li key={index} className="flex flex-col gap-1">
      {renderBlocks(item.blocks, basePath)}
    </li>
  );
}

function renderBlocks(blocks: Block[], basePath: string): ReactNode[] {
  return blocks.map((block, i) => {
    switch (block.t) {
      case 'p':
        return (
          <p key={i} className="my-2 whitespace-pre-wrap leading-relaxed">
            {renderInline(block.inline, basePath)}
          </p>
        );

      case 'heading': {
        const content = renderInline(block.inline, basePath);
        switch (block.level) {
          case 1:
            return (
              <h1 key={i} className="mt-6 mb-3 border-b border-editorWidget-border pb-2 text-xl font-semibold first:mt-0">
                {content}
              </h1>
            );
          case 2:
            return (
              <h2 key={i} className="mt-5 mb-2.5 border-b border-editorWidget-border pb-1.5 text-lg font-semibold">
                {content}
              </h2>
            );
          case 3:
            return (
              <h3 key={i} className="mt-4 mb-2 text-base font-semibold">
                {content}
              </h3>
            );
          case 4:
            return (
              <h4 key={i} className="mt-3 mb-1.5 text-sm font-semibold">
                {content}
              </h4>
            );
          case 5:
            return (
              <h5 key={i} className="mt-2.5 mb-1 text-xs font-semibold">
                {content}
              </h5>
            );
          default:
            return (
              <h6 key={i} className="mt-2 mb-1 text-xs font-semibold text-descriptionForeground">
                {content}
              </h6>
            );
        }
      }

      case 'code':
        return <CodeBlock key={i} lang={block.lang} text={block.text} />;

      case 'list': {
        const isTaskList = block.items.some((item) => item.checked !== null && item.checked !== undefined);
        if (isTaskList) {
          return (
            <ul key={i} className="my-2 flex list-none flex-col gap-1.5 pl-1">
              {block.items.map((item, j) => renderListItem(item, j, basePath))}
            </ul>
          );
        }

        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List
            key={i}
            start={block.ordered ? block.start : undefined}
            className={`${block.ordered ? 'list-decimal' : 'list-disc'} my-2 flex flex-col gap-1 pl-5`}
          >
            {block.items.map((item, j) => renderListItem(item, j, basePath))}
          </List>
        );
      }

      case 'quote':
        return (
          <blockquote key={i} className="my-2 flex flex-col gap-2 border-l-2 border-chat-thoughtBorder pl-3 text-chat-thoughtForeground italic">
            {renderBlocks(block.blocks, basePath)}
          </blockquote>
        );

      case 'table':
        return (
          <div key={i} className="my-3 overflow-x-auto">
            <table className="min-w-full border-collapse border border-panel-border text-xs">
              <thead className="bg-chat-codeBackground text-foreground">
                <tr>
                  {block.headers.map((h, colIdx) => {
                    const align = block.alignments[colIdx];
                    const alignClass = align ? ALIGN_CLASS[align] : 'text-left';
                    return (
                      <th key={colIdx} className={`border border-panel-border px-3 py-1.5 font-semibold ${alignClass}`}>
                        {renderInline(h.inline, basePath)}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {block.rows.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-list-hoverBackground">
                    {row.map((cell, colIdx) => {
                      const align = block.alignments[colIdx];
                      const alignClass = align ? ALIGN_CLASS[align] : 'text-left';
                      return (
                        <td key={colIdx} className={`border border-panel-border px-3 py-1.5 ${alignClass}`}>
                          {renderInline(cell.inline, basePath)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );

      case 'hr':
        return <hr key={i} className="my-4 border-panel-border" />;
    }
  });
}

export const MarkdownPreview = memo(function MarkdownPreview({ path }: { path: string }) {
  const [text, setText] = useState<string>('');
  const debounceTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    retain(path);
    void ensureLoaded(path).then(() => {
      const model = modelOf(path);
      if (model) {
        setText(model.getValue());
      }
    });

    const model = modelOf(path);
    const listener = model?.onDidChangeContent(() => {
      window.clearTimeout(debounceTimer.current);
      debounceTimer.current = window.setTimeout(() => {
        setText(model.getValue());
      }, 100);
    });

    return () => {
      window.clearTimeout(debounceTimer.current);
      listener?.dispose();
      release(path);
    };
  }, [path]);

  const blocks = useMemo(() => parseMarkdown(text), [text]);

  return (
    <div className="h-full overflow-auto bg-editor-background text-foreground select-text">
      <div className="mx-auto max-w-3xl px-8 py-6 leading-relaxed">
        {blocks.length === 0 ? <p className="text-xs text-descriptionForeground italic">Empty document</p> : renderBlocks(blocks, path)}
      </div>
    </div>
  );
});

export function MarkdownPreviewPanel({ params }: IDockviewPanelProps<{ path: string }>) {
  return <MarkdownPreview path={params.path} />;
}
