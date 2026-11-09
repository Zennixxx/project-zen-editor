import { editorView } from '../../panels/views';
import { Workbench } from '../../shell/Workbench';

function Preview() {
  return (
    <div className="bg-editor-background text-foreground h-full overflow-auto px-8 py-6 leading-relaxed">
      <h1 className="border-editorWidget-border border-b pb-2 text-xl font-semibold">orders-service</h1>
      <p className="mt-3">Order processing API with retry-safe storage.</p>
      <h2 className="mt-5 text-lg font-semibold">Getting started</h2>
      <pre className="bg-input-background mt-2 rounded-md p-3 font-mono text-xs leading-5">{'python -m venv .venv\npip install -e .\npytest'}</pre>
      <ul className="mt-3 list-disc pl-5">
        <li>
          <strong>Retries:</strong> transient storage errors back off exponentially
        </li>
        <li>
          <strong>Config:</strong> see <code className="bg-input-background rounded-sm px-1 font-mono text-xs">pyproject.toml</code>
        </li>
      </ul>
    </div>
  );
}

export function MarkdownPreview() {
  return <Workbench panel={null} editors={[[editorView('README.md')], [{ id: 'preview', title: 'Preview README.md', node: <Preview />, actions: 'editor' }]]} />;
}
