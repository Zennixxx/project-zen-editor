import { ChevronRight, CircleAlert, CircleCheck, Filter, Info, Lightbulb, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { fileIconUrl } from '../../icons/fileIcons';
import { useWorkspace } from '../../store/workspace';
import { Badge, EmptyState, IconButton, Input, ListRow, cn } from '../../ui';
import { openInEditor } from '../explorer/actions';
import { ALL_SEVERITIES, countProblems, groupProblems, type Problem, type Severity } from './problemsModel';
import { useProblems } from './problems';

const ICON: Record<Severity, React.ReactNode> = {
  error: <CircleAlert size={14} className="text-editorError-foreground shrink-0" />,
  warning: <TriangleAlert size={14} className="text-editorWarning-foreground shrink-0" />,
  info: <Info size={14} className="text-editorInfo-foreground shrink-0" />,
  hint: <Lightbulb size={14} className="text-descriptionForeground shrink-0" />,
};

const TOGGLES: { severity: Severity; label: string }[] = [
  { severity: 'error', label: 'Errors' },
  { severity: 'warning', label: 'Warnings' },
  { severity: 'info', label: 'Information' },
  { severity: 'hint', label: 'Hints' },
];

const rowKey = (problem: Problem): string => `${problem.uri}|${problem.owner}|${problem.line}|${problem.column}|${problem.message}`;

function open(problem: Problem, preview: boolean): void {
  const length = problem.endLine === problem.line ? Math.max(0, problem.endColumn - problem.column) : 0;
  openInEditor(problem.path, preview, { line: problem.line, column: problem.column, length });
}

export function ProblemsView() {
  const problems = useProblems((s) => s.problems);
  const folder = useWorkspace((s) => s.folder);
  const [text, setText] = useState('');
  const [severities, setSeverities] = useState(ALL_SEVERITIES);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState('');

  const counts = useMemo(() => countProblems(problems), [problems]);
  const groups = useMemo(() => groupProblems(problems, { text, severities }, folder), [problems, text, severities, folder]);

  const toggleGroup = (path: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  return (
    <div className="bg-panel-background flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-end gap-1 px-3 pt-1.5">
        {TOGGLES.map(({ severity, label }) => (
          <IconButton
            key={severity}
            label={`${label} (${counts[severity]})`}
            size="sm"
            pressed={severities[severity]}
            className="w-auto gap-1 px-1.5"
            onClick={() => setSeverities((current) => ({ ...current, [severity]: !current[severity] }))}
          >
            {ICON[severity]}
            <span className="text-xs">{counts[severity]}</span>
          </IconButton>
        ))}
        <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Filter (e.g. text, **/*.py, !**/tests/**)" leading={<Filter size={13} />} className="w-72" />
      </div>
      <div role="listbox" className="min-h-0 flex-1 overflow-auto py-1">
        {groups.length === 0 && (
          <EmptyState
            icon={<CircleCheck size={24} />}
            title={problems.length === 0 ? 'No problems detected' : 'No problems match the filter'}
            description={problems.length === 0 ? 'Errors and warnings from language servers appear here for open files.' : undefined}
          />
        )}
        {groups.map((group) => {
          const closed = collapsed.has(group.path);
          return (
            <div key={group.path}>
              <ListRow
                indent={8}
                aria-expanded={!closed}
                leading={
                  <>
                    <ChevronRight size={14} className={cn('text-descriptionForeground transition-transform', !closed && 'rotate-90')} />
                    <img src={fileIconUrl(group.name)} alt="" className="size-4" />
                  </>
                }
                trailing={<Badge tone="neutral">{group.problems.length}</Badge>}
                onClick={() => toggleGroup(group.path)}
              >
                {group.name} <span className="text-descriptionForeground ml-1 text-xs">{group.dir}</span>
              </ListRow>
              {!closed &&
                group.problems.map((problem) => {
                  const key = rowKey(problem);
                  return (
                    <ListRow
                      key={key}
                      indent={36}
                      selected={selected === key}
                      leading={ICON[problem.severity]}
                      title={problem.message}
                      trailing={
                        <span className="text-descriptionForeground shrink-0 text-xs">
                          [Ln {problem.line}, Col {problem.column}]
                        </span>
                      }
                      onClick={() => {
                        setSelected(key);
                        open(problem, true);
                      }}
                      onDoubleClick={() => open(problem, false)}
                    >
                      {problem.message}{' '}
                      <span className="text-descriptionForeground ml-1 text-xs">
                        {problem.source}
                        {problem.code && `(${problem.code})`}
                      </span>
                    </ListRow>
                  );
                })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
