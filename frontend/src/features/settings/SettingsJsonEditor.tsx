import { AlertCircle } from 'lucide-react';
import { useSettings } from '../../store/settings';
import { readSettings, type SettingsScope } from '../../theme/settings';

interface SettingsJsonEditorProps {
  scope: SettingsScope;
}

export function SettingsJsonEditor({ scope }: SettingsJsonEditorProps) {
  const sources = useSettings((s) => s.sources);
  const setRaw = useSettings((s) => s.setRaw);
  const text = sources[scope];
  const { diagnostics } = readSettings(sources);
  const scopeDiagnostics = diagnostics.filter((d) => d.scope === scope);

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 p-2">
        <textarea
          aria-label={`${scope} settings.json`}
          value={text}
          onChange={(e) => setRaw(scope, e.target.value)}
          spellCheck={false}
          className="bg-input-background text-editor-foreground border-input-border focus:border-focusBorder h-full w-full resize-none rounded-md border p-3 font-mono text-xs leading-relaxed outline-none"
        />
      </div>
      {scopeDiagnostics.length > 0 && (
        <div className="bg-editorWidget-background border-editorWidget-border shrink-0 border-t p-2">
          <div className="flex flex-col gap-1">
            {scopeDiagnostics.map((d, index) => (
              <div key={index} className="text-editorError-foreground flex items-center gap-1.5 text-xs">
                <AlertCircle size={13} className="shrink-0" />
                <span>
                  {d.line ? `Line ${d.line}: ` : ''}
                  {d.message}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
