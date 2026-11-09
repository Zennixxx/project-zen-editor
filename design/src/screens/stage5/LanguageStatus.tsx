import { FileCode2 } from 'lucide-react';
import type { ScreenProps } from '../../app/screen';
import { editorView } from '../../panels/views';
import { QuickPick, type QuickPickItem } from '../../shell/QuickPick';
import { StatusItem } from '../../shell/StatusBar';
import { Workbench } from '../../shell/Workbench';
import { Spinner } from '../../ui';

const INTERPRETERS: QuickPickItem[] = [
  { label: 'Python 3.12.10 (.venv)', description: '.venv\\Scripts\\python.exe', detail: 'Recommended' },
  { group: 'Conda', label: 'Python 3.11.9 (ml)', description: 'C:\\conda\\envs\\ml\\python.exe' },
  { label: 'Python 3.10.14 (base)', description: 'C:\\conda\\python.exe' },
  { group: 'PATH', label: 'Python 3.12.10', description: 'C:\\Python312\\python.exe' },
  { group: 'Other', label: 'Enter interpreter path…' },
];

const PROJECTS: QuickPickItem[] = [
  { icon: <FileCode2 size={14} />, label: 'Orders.sln', description: 'D:\\work\\Orders.Api', detail: '3 projects' },
  { icon: <FileCode2 size={14} />, label: 'Orders.Api.csproj', description: 'src\\Orders.Api' },
  { icon: <FileCode2 size={14} />, label: 'Orders.Core.csproj', description: 'src\\Orders.Core' },
  { icon: <FileCode2 size={14} />, label: 'Orders.Tests.csproj', description: 'tests\\Orders.Tests' },
];

export function LanguageStatus({ state }: ScreenProps) {
  const csharp = state === 'project';
  return (
    <Workbench
      editors={[[csharp ? editorView('OrderService.cs', { indentGuides: 4 }) : editorView('service.py', { indentGuides: 4 })]]}
      status={{
        language: csharp ? 'C# · Orders.sln' : undefined,
        right:
          state === 'progress' ? (
            <StatusItem title="$/progress">
              <Spinner size={12} className="text-statusBar-foreground" /> basedpyright: indexing 42%
            </StatusItem>
          ) : undefined,
      }}
      overlay={
        state === 'interpreter' ? (
          <QuickPick placeholder="Select Python Interpreter" items={INTERPRETERS} />
        ) : csharp ? (
          <QuickPick placeholder="Select the project to load" items={PROJECTS} />
        ) : undefined
      }
    />
  );
}
