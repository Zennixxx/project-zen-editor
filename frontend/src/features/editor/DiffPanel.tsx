import { useEffect, useRef, useState } from 'react';
import { useThemeSettings } from '../../store/settings';
import { EDITOR_METRICS } from '../../theme/editorMetrics';
import { CODE_FONT_STACK } from '../../theme/fonts';
import { EmptyState } from '../../ui';
import { ConflictBanner } from './Banner';
import { diskText, modelOf, release, retain, useDocs } from './documents';
import { startMonaco } from './loadMonaco';

/** Compare view for a conflict: the file on disk against the unsaved buffer. */
export function DiffPanel({ path }: { path: string }) {
  const host = useRef<HTMLDivElement>(null);
  const { codeSize } = useThemeSettings();
  const [error, setError] = useState('');
  const conflict = useDocs((state) => state.docs[path]?.conflict ?? false);

  useEffect(() => {
    let cancelled = false;
    let dispose = () => undefined as void;
    retain(path);
    void Promise.all([startMonaco(), diskText(path)])
      .then(([monaco, text]) => {
        const modified = modelOf(path);
        if (cancelled || !host.current || !modified) return;
        const original = monaco.editor.createModel(text, modified.getLanguageId());
        const editor = monaco.editor.createDiffEditor(host.current, {
          automaticLayout: true,
          fontFamily: CODE_FONT_STACK,
          fontSize: codeSize,
          lineHeight: EDITOR_METRICS.lineHeight,
          originalEditable: false,
          fixedOverflowWidgets: true,
          scrollBeyondLastLine: false,
        });
        editor.setModel({ original, modified });
        dispose = () => {
          editor.dispose();
          original.dispose();
        };
      })
      .catch((reason: unknown) => setError(String(reason).replace(/^Error: /, '')));
    return () => {
      cancelled = true;
      dispose();
      release(path);
    };
  }, [path, codeSize]);

  if (error) return <EmptyState title="Cannot compare this file" description={error} />;
  return (
    <div className="bg-editor-background flex h-full flex-col">
      {conflict && <ConflictBanner path={path} compare={false} />}
      <div ref={host} className="min-h-0 flex-1" />
    </div>
  );
}
