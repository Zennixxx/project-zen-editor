import type { ReactNode } from 'react';
import { Encoding, EOL } from '../../services/files';
import { openPicker, type PickerItem } from '../../store/overlays';
import { activeCodeEditor, runEditorAction, updateActiveEditor, useActiveEditor } from './activeEditor';
import { modelOf, reopenWithEncoding, saveWithEncoding, setEol, useDocs } from './documents';
import { startMonaco } from './loadMonaco';

export const ENCODING_LABELS: Record<string, string> = {
  [Encoding.UTF8]: 'UTF-8',
  [Encoding.UTF8BOM]: 'UTF-8 with BOM',
  [Encoding.UTF16LE]: 'UTF-16 LE',
  [Encoding.UTF16BE]: 'UTF-16 BE',
  [Encoding.Windows1251]: 'Windows 1251',
};

const ENCODINGS = [Encoding.UTF8, Encoding.UTF8BOM, Encoding.UTF16LE, Encoding.UTF16BE, Encoding.Windows1251];

function Item({ title, onClick, children }: { title: string; onClick?: () => void; children: ReactNode }) {
  return (
    <button type="button" title={title} className="wb-status-item flex items-center gap-1 px-2 whitespace-nowrap" onClick={onClick}>
      {children}
    </button>
  );
}

function pickEncoding(path: string, current: Encoding, placeholder: string, apply: (path: string, encoding: Encoding) => Promise<void>): void {
  const items: PickerItem[] = ENCODINGS.map((encoding) => ({
    label: ENCODING_LABELS[encoding] ?? encoding,
    description: encoding === Encoding.Windows1251 ? 'Cyrillic' : undefined,
    detail: encoding === current ? 'Current' : undefined,
    run: () => void apply(path, encoding),
  }));
  openPicker(placeholder, items, Math.max(0, ENCODINGS.indexOf(current)));
}

function chooseEncodingAction(path: string, current: Encoding): void {
  openPicker('Select Action', [
    { label: 'Reopen with Encoding', run: () => pickEncoding(path, current, 'Select File Encoding to Reopen', reopenWithEncoding) },
    { label: 'Save with Encoding', run: () => pickEncoding(path, current, 'Select File Encoding to Save', saveWithEncoding) },
  ]);
}

function chooseEol(path: string, current: EOL): void {
  const options = [
    { value: EOL.LF, label: 'LF' },
    { value: EOL.CRLF, label: 'CRLF' },
  ];
  openPicker(
    'Select End of Line Sequence',
    options.map(({ value, label }) => ({ label, detail: value === current ? 'Current' : undefined, run: () => void setEol(path, value) })),
    options.findIndex(({ value }) => value === current),
  );
}

async function chooseLanguage(path: string, current: string): Promise<void> {
  const monaco = await startMonaco();
  const model = modelOf(path);
  if (!model) return;
  const languages = monaco.languages
    .getLanguages()
    .map((language) => ({ id: language.id, label: language.aliases?.[0] ?? language.id }))
    .sort((a, b) => a.label.localeCompare(b.label));
  openPicker(
    'Select Language Mode',
    languages.map(({ id, label }) => ({ label, description: id, detail: id === current ? 'Current' : undefined, run: () => monaco.editor.setModelLanguage(model, id) })),
    Math.max(
      0,
      languages.findIndex(({ id }) => id === current),
    ),
  );
}

function chooseIndent(path: string, panelId: string, tabSize: number, insertSpaces: boolean): void {
  const model = modelOf(path);
  if (!model) return;
  const size = (useSpaces: boolean) =>
    openPicker(
      'Select Tab Size',
      [1, 2, 3, 4, 5, 6, 7, 8].map((value) => ({
        label: String(value),
        detail: value === tabSize ? 'Current' : undefined,
        run: () => model.updateOptions({ tabSize: value, indentSize: value, insertSpaces: useSpaces }),
      })),
      tabSize - 1,
    );
  openPicker('Select Action', [
    { label: 'Indent Using Spaces', detail: insertSpaces ? String(tabSize) : undefined, run: () => size(true) },
    { label: 'Indent Using Tabs', detail: insertSpaces ? undefined : String(tabSize), run: () => size(false) },
    {
      label: 'Detect Indentation from Content',
      run: () => {
        model.detectIndentation(insertSpaces, tabSize);
        const options = model.getOptions();
        updateActiveEditor(panelId, { tabSize: options.tabSize, insertSpaces: options.insertSpaces });
      },
    },
    { label: 'Convert Indentation to Spaces', run: () => runEditorAction('editor.action.indentationToSpaces') },
    { label: 'Convert Indentation to Tabs', run: () => runEditorAction('editor.action.indentationToTabs') },
  ]);
}

function languageLabel(id: string, known: Record<string, string>): string {
  return known[id] ?? (id ? id.charAt(0).toUpperCase() + id.slice(1) : '');
}

const LANGUAGE_NAMES: Record<string, string> = {
  csharp: 'C#',
  cpp: 'C++',
  plaintext: 'Plain Text',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  typescriptreact: 'TypeScript JSX',
  javascriptreact: 'JavaScript JSX',
  json: 'JSON',
  jsonc: 'JSON with Comments',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  xml: 'XML',
  yaml: 'YAML',
  toml: 'TOML',
  sql: 'SQL',
  shellscript: 'Shell Script',
  powershell: 'PowerShell',
  fsharp: 'F#',
};

/** Cursor, indentation, encoding, line ending and language of the active editor. */
export function EditorStatus() {
  const { path, panelId, line, column, selected, language, tabSize, insertSpaces, note } = useActiveEditor();
  const doc = useDocs((state) => (path ? state.docs[path] : undefined));

  if (note) {
    return (
      <div className="flex h-full items-center">
        <Item title="File information">{note}</Item>
      </div>
    );
  }
  if (!path || !panelId || !doc || doc.kind !== 'text') return null;

  return (
    <div className="flex h-full items-center">
      {doc.large && <Item title="Reduced features for large files">Large file mode</Item>}
      <Item title="Go to Line/Column" onClick={() => activeCodeEditor() && runEditorAction('editor.action.gotoLine')}>
        Ln {line}, Col {column}
        {selected > 0 && ` (${selected} selected)`}
      </Item>
      <Item title="Select Indentation" onClick={() => chooseIndent(path, panelId, tabSize, insertSpaces)}>
        {insertSpaces ? 'Spaces' : 'Tab Size'}: {tabSize}
      </Item>
      <Item title="Select Encoding" onClick={() => chooseEncodingAction(path, doc.encoding)}>
        {ENCODING_LABELS[doc.encoding] ?? doc.encoding}
      </Item>
      <Item title="Select End of Line Sequence" onClick={() => chooseEol(path, doc.eol)}>
        {doc.eol === EOL.CRLF ? 'CRLF' : 'LF'}
      </Item>
      <Item title="Select Language Mode" onClick={() => void chooseLanguage(path, language)}>
        {languageLabel(language, LANGUAGE_NAMES)}
      </Item>
    </div>
  );
}
