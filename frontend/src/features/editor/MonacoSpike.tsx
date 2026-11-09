import * as monaco from '@codingame/monaco-vscode-editor-api';
import { useEffect, useRef, useState } from 'react';
import { useThemeSettings } from '../../store/settings';
import { EDITOR_METRICS } from '../../theme/editorMetrics';
import { CODE_FONT_STACK } from '../../theme/fonts';
import { useResolvedTheme } from '../../workbench/useThemeStyle';
import { setupMonaco } from './monacoSetup';

const SAMPLES = [
  {
    path: '/spike/orders.py',
    language: 'python',
    text: `from dataclasses import dataclass\n\nTAX_RATE = 0.2\n\n\n@dataclass\nclass Order:\n    """A customer order."""\n\n    id: int\n    total: float = 0.0\n\n    def with_tax(self) -> float:\n        # Tax is added on top of the total.\n        return self.total * (1 + TAX_RATE)\n\n\nprint(f"{Order(1, 10).with_tax():.2f}")\n`,
  },
  {
    path: '/spike/Orders.cs',
    language: 'csharp',
    text: `using System;\n\nnamespace Billing;\n\npublic sealed record Order(int Id, decimal Total)\n{\n    private const decimal TaxRate = 0.2m;\n\n    // Tax is added on top of the total.\n    public decimal WithTax() => Total * (1 + TaxRate);\n}\n\npublic static class Program\n{\n    public static void Main() => Console.WriteLine($"{new Order(1, 10m).WithTax():F2}");\n}\n`,
  },
  {
    path: '/spike/pyproject.toml',
    language: 'toml',
    text: `# Project metadata\n[project]\nname = "orders"\nversion = "1.2.0"\nrequires-python = ">=3.12"\ndependencies = ["httpx>=0.27", "pydantic"]\n\n[tool.ruff]\nline-length = 120\nfix = true\n`,
  },
];

/** Stage 0 spike (`/?spike=monaco`): real Monaco next to the provisional editor metrics. */
export default function MonacoSpike() {
  const theme = useResolvedTheme();
  const { codeSize } = useThemeSettings();
  const hosts = useRef<(HTMLDivElement | null)[]>([]);
  const [readout, setReadout] = useState('');

  useEffect(() => {
    let disposed = false;
    const disposables: monaco.IDisposable[] = [];
    void setupMonaco(theme.textMate).then(async () => {
      if (disposed) return;
      await document.fonts.load(`${codeSize}px 'JetBrains Mono Variable'`);
      SAMPLES.forEach((sample, i) => {
        const host = hosts.current[i];
        if (!host) return;
        const uri = monaco.Uri.file(sample.path);
        const model = monaco.editor.getModel(uri) ?? monaco.editor.createModel(sample.text, sample.language, uri);
        const editor = monaco.editor.create(host, {
          model,
          automaticLayout: true,
          fontFamily: CODE_FONT_STACK,
          fontSize: codeSize,
          fontLigatures: true,
          lineHeight: EDITOR_METRICS.lineHeight,
          glyphMargin: true,
          lineNumbersMinChars: 3,
          minimap: { enabled: true, maxColumn: EDITOR_METRICS.minimapWidth },
        });
        disposables.push(editor);
        if (i === 0) {
          const info = editor.getLayoutInfo();
          setReadout(
            JSON.stringify({
              lineHeightPx: editor.getOption(monaco.editor.EditorOption.lineHeight),
              gutterWidth: info.contentLeft,
              glyphMarginWidth: info.glyphMarginWidth,
              lineNumbersWidth: info.lineNumbersWidth,
              decorationsWidth: info.decorationsWidth,
              minimapWidth: info.minimap.minimapWidth,
              minimapLineHeight: info.minimap.minimapLineHeight,
            }),
          );
        }
      });
    });
    return () => {
      disposed = true;
      disposables.forEach((disposable) => disposable.dispose());
    };
    // Monaco boots once for the spike; live theme changes are Stage 1 work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        {SAMPLES.map((sample, i) => (
          <div
            key={sample.path}
            data-spike={sample.language}
            ref={(element) => {
              hosts.current[i] = element;
            }}
            className={`h-full min-w-0 ${i === 0 ? 'flex-2' : 'flex-1'}`}
          />
        ))}
      </div>
      <pre id="spike-metrics" className="text-descriptionForeground p-2 text-xs">
        {readout}
      </pre>
    </div>
  );
}
