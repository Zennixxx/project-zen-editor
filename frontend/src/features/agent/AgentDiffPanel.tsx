import type { editor as MonacoEditor } from '@codingame/monaco-vscode-editor-api';
import type { IDockviewPanelProps } from 'dockview-react';
import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useThemeSettings } from '../../store/settings';
import { Button, EmptyState } from '../../ui';
import { diffEditorOptions } from '../editor/diffOptions';
import { startMonaco } from '../editor/loadMonaco';
import type { AgentDiffParams } from './diff';
import { decideEdit, useAgent } from './store';

const lf = (text: string): string => text.replaceAll('\r\n', '\n');

/** Original against proposed for one staged edit of the agent. */
export function AgentDiffPanel({ api, params }: IDockviewPanelProps<AgentDiffParams>) {
  const { conversationId, path } = params;
  const host = useRef<HTMLDivElement>(null);
  const models = useRef<{ original: MonacoEditor.ITextModel; proposed: MonacoEditor.ITextModel } | null>(null);
  const { codeSize } = useThemeSettings();
  const found = useAgent((state) => state.convs[conversationId]?.conv.pendingEdits.find((edit) => edit.path === path));
  const edit = found;
  const available = found !== undefined;
  const latest = useRef(found);
  const [error, setError] = useState('');

  useEffect(() => {
    latest.current = found;
  });

  useEffect(() => {
    let cancelled = false;
    let dispose = () => undefined as void;
    void startMonaco()
      .then((monaco) => {
        const seen = latest.current;
        if (cancelled || !host.current || !seen) return;
        const uri = (side: string) => monaco.Uri.file(path).with({ scheme: 'zen-agent', query: `${api.id}:${side}` });
        const original = monaco.editor.createModel(seen.original, undefined, uri('original'));
        const proposed = monaco.editor.createModel(seen.proposed, undefined, uri('proposed'));
        const editor = monaco.editor.createDiffEditor(host.current, { ...diffEditorOptions(codeSize), readOnly: true, renderSideBySide: true });
        editor.setModel({ original, modified: proposed });
        models.current = { original, proposed };
        dispose = () => {
          editor.dispose();
          original.dispose();
          proposed.dispose();
          models.current = null;
        };
      })
      .catch((reason: unknown) => setError(String(reason).replace(/^Error: /, '')));
    return () => {
      cancelled = true;
      dispose();
    };
    // The font size applies live below; rebuilding the editor would lose its scroll position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, path, available]);

  useEffect(() => {
    const current = models.current;
    if (!current || !edit) return;
    if (lf(current.original.getValue()) !== lf(edit.original)) current.original.setValue(edit.original);
    if (lf(current.proposed.getValue()) !== lf(edit.proposed)) current.proposed.setValue(edit.proposed);
  }, [edit]);

  if (error) return <EmptyState title="Cannot show this diff" description={error} />;
  if (!edit) return <EmptyState title="This edit is no longer available" description="The conversation was changed or its edits were resolved." />;

  return (
    <div className="bg-editor-background flex h-full flex-col">
      <div className="text-descriptionForeground flex h-8 shrink-0 items-center justify-between gap-3 px-3 text-xs">
        <span className="truncate">
          <span className="font-mono">{edit.rel}</span> · {edit.kind}
        </span>
        {edit.status === 'pending' ? (
          <span className="flex shrink-0 gap-1.5">
            <Button className="h-6" onClick={() => void decideEdit(edit.path, false, conversationId)}>
              <X size={13} /> Reject
            </Button>
            <Button variant="primary" className="h-6" onClick={() => void decideEdit(edit.path, true, conversationId)}>
              <Check size={13} /> Accept
            </Button>
          </span>
        ) : (
          <span className="capitalize">{edit.status}</span>
        )}
      </div>
      <div ref={host} className="min-h-0 flex-1" />
    </div>
  );
}
