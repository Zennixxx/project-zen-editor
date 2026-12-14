import { useEffect } from 'react';
import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import { executeCommand } from '../../commands/registry';
import { useSettings } from '../../store/settings';
import { useWorkspace } from '../../store/workspace';
import { Spinner } from '../../ui';
import { useActiveEditor } from '../editor/activeEditor';
import { chooseInterpreter, chooseProject, loadInterpreters } from './pickers';
import { INTERPRETER_SETTING, PROJECT_SETTING, stringSetting } from './settings';
import { useProblems } from './problems';
import { countProblems } from './problemsModel';
import { restartServer } from './manager';
import { serversFor, useLsp } from './store';
import { pathKey } from './uri';
import type { LspServerStatus } from '../../services/events';
import { selectOutput } from '../output/store';
import { notifyMissing } from './install';

function Item({ title, onClick, children }: { title: string; onClick?: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={title} className="wb-status-item flex items-center gap-1 px-2 whitespace-nowrap" onClick={onClick}>
      {children}
    </button>
  );
}

/** Error and warning counts; a click focuses the Problems view. Plus the `$/progress` of the servers. */
export function LspStatusLeft() {
  const hasFolder = useWorkspace((s) => s.folder !== '');
  const problems = useProblems((s) => s.problems);
  const progress = useLsp((s) => s.progress);
  const servers = useLsp((s) => s.servers);
  if (!hasFolder) return null;
  const counts = countProblems(problems);
  const current = Object.values(progress)[0];
  const label = current && [servers[current.server]?.name ?? current.server, current.title, current.message].filter(Boolean).join(': ');
  return (
    <>
      <Item title="Problems" onClick={() => executeCommand('workbench.view.problems')}>
        <CircleX size={13} /> {counts.error} <TriangleAlert size={13} /> {counts.warning}
      </Item>
      {current && (
        <Item title="Language server progress" onClick={() => executeCommand('workbench.view.output')}>
          <Spinner size={12} className="text-statusBar-foreground" /> {label}
          {current.percentage > 0 && ` ${current.percentage}%`}
        </Item>
      )}
    </>
  );
}

function ServerItem({ server }: { server: LspServerStatus }) {
  const busy = server.state === 'starting' || server.state === 'restarting';
  const failed = server.state === 'crashed' || server.state === 'missing';
  const onClick = () => {
    if (server.state === 'crashed' || server.state === 'stopped') void restartServer(server.id);
    else if (server.state === 'missing') notifyMissing(server, () => void restartServer(server.id));
    else {
      selectOutput(server.name);
      executeCommand('workbench.view.output');
    }
  };
  const title = `${server.name}: ${server.state}${server.message ? ` - ${server.message}` : ''}${server.state === 'crashed' ? '. Click to restart' : ''}`;
  return (
    <Item title={title} onClick={onClick}>
      {busy ? <Spinner size={12} className="text-statusBar-foreground" /> : failed ? <TriangleAlert size={12} /> : <CircleCheck size={12} />}
      {server.name}
    </Item>
  );
}

function interpreterLabel(path: string, known: { path: string; label: string; version: string }[]): string {
  if (!path) return 'Python: auto';
  const match = known.find((item) => pathKey(item.path) === pathKey(path));
  return match?.label || (match ? `Python ${match.version}` : `Python (${path.split(/[\\/]/).slice(-3, -2)[0] ?? path})`);
}

/** Per-language items: server state, interpreter or project. They follow the language of the active editor. */
export function LspStatusRight() {
  const language = useActiveEditor((s) => s.language);
  const servers = useLsp((s) => s.servers);
  const order = useLsp((s) => s.order);
  const interpreters = useLsp((s) => s.interpreters);
  const sources = useSettings((s) => s.sources);
  const needInterpreters = language === 'python' && interpreters.length === 0;
  useEffect(() => {
    if (needInterpreters) void loadInterpreters().catch((error: unknown) => console.error('list interpreters', error));
  }, [needInterpreters]);
  if (!language) return null;
  const forLanguage = order.flatMap((id) => (servers[id]?.languages?.includes(language) && servers[id].state !== 'stopped' ? [servers[id]] : []));
  if (forLanguage.length === 0 && serversFor(language).length === 0) return null;
  const interpreter = stringSetting(sources, INTERPRETER_SETTING);
  const project = stringSetting(sources, PROJECT_SETTING);
  return (
    <>
      {forLanguage.map((server) => (
        <ServerItem key={server.id} server={server} />
      ))}
      {language === 'python' && (
        <Item title="Select Python Interpreter" onClick={() => void chooseInterpreter()}>
          {interpreterLabel(interpreter, interpreters)}
        </Item>
      )}
      {language === 'csharp' && (
        <Item title="Select the C# project" onClick={() => void chooseProject()}>
          {project ? `C# · ${project.slice(project.lastIndexOf('/') + 1)}` : 'C# · Select project'}
        </Item>
      )}
    </>
  );
}
