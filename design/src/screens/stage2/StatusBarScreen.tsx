import type { ScreenProps } from '../../app/screen';
import { editorView } from '../../panels/views';
import { QuickPick, type QuickPickItem } from '../../shell/QuickPick';
import { StatusItem } from '../../shell/StatusBar';
import { Workbench } from '../../shell/Workbench';

const PICKERS: Record<string, { placeholder: string; items: QuickPickItem[]; active: number }> = {
  encoding: {
    placeholder: 'Select File Encoding to Reopen',
    active: 1,
    items: [{ label: 'UTF-8' }, { label: 'UTF-8 with BOM', detail: 'Current' }, { label: 'UTF-16 LE' }, { label: 'UTF-16 BE' }, { label: 'Windows 1251', description: 'Cyrillic' }],
  },
  eol: { placeholder: 'Select End of Line Sequence', active: 1, items: [{ label: 'LF' }, { label: 'CRLF', detail: 'Current' }] },
  indent: {
    placeholder: 'Select Action',
    active: 0,
    items: [{ label: 'Indent Using Spaces', detail: '4' }, { label: 'Indent Using Tabs' }, { label: 'Detect Indentation from Content' }, { label: 'Convert Indentation to Tabs' }],
  },
};

export function StatusBarScreen({ state }: ScreenProps) {
  const picker = PICKERS[state];
  return (
    <Workbench
      editors={[[editorView('OrderService.cs', { indentGuides: 4 })]]}
      status={{
        position: null,
        indent: null,
        encoding: null,
        eol: null,
        language: null,
        right: (
          <>
            <StatusItem>Ln 15, Col 21</StatusItem>
            <StatusItem active={state === 'indent'}>Spaces: 4</StatusItem>
            <StatusItem active={state === 'encoding'}>UTF-8 with BOM</StatusItem>
            <StatusItem active={state === 'eol'}>CRLF</StatusItem>
            <StatusItem>C#</StatusItem>
          </>
        ),
      }}
      overlay={picker && <QuickPick placeholder={picker.placeholder} items={picker.items} active={picker.active} />}
    />
  );
}
