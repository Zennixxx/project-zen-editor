import { create } from 'zustand';
import { useDocs } from '../editor/documents';
import type { MonacoApi } from '../editor/loadMonaco';
import { resolveDocPath } from './bridge';
import { countProblems, severityOfMarker, type Problem, type ProblemCounts } from './problemsModel';
import { fsPathFromLspUri, lspUriFromUriPath } from './uri';

const REFRESH_DELAY_MS = 80;

interface ProblemsState {
  problems: Problem[];
}

/** Every marker of every owner, as the Problems panel, the status bar and the agent context see them. */
export const useProblems = create<ProblemsState>(() => ({ problems: [] }));

export const getProblems = (): Problem[] => useProblems.getState().problems;

export const getProblemCounts = (): ProblemCounts => countProblems(getProblems());

function collect(monaco: MonacoApi): Problem[] {
  return monaco.editor.getModelMarkers({}).flatMap((marker): Problem[] => {
    if (marker.resource.scheme !== 'file') return [];
    const fsPath = fsPathFromLspUri(lspUriFromUriPath(marker.resource.path)) ?? marker.resource.fsPath;
    const code = typeof marker.code === 'object' ? marker.code.value : (marker.code ?? '');
    return [
      {
        uri: marker.resource.toString(),
        path: resolveDocPath(fsPath),
        owner: marker.owner,
        severity: severityOfMarker(marker.severity),
        message: marker.message,
        source: marker.source ?? '',
        code,
        line: marker.startLineNumber,
        column: marker.startColumn,
        endLine: marker.endLineNumber,
        endColumn: marker.endColumn,
      },
    ];
  });
}

let started = false;

/** Follows Monaco's markers; safe to call more than once. */
export function startProblems(monaco: MonacoApi): void {
  if (started) return;
  started = true;
  let timer: number | undefined;
  const refresh = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => useProblems.setState({ problems: collect(monaco) }), REFRESH_DELAY_MS);
  };
  monaco.editor.onDidChangeMarkers(refresh);
  // A file renamed or closed changes its path key without a marker event.
  useDocs.subscribe((state, previous) => {
    if (Object.keys(state.docs).length !== Object.keys(previous.docs).length) refresh();
  });
  refresh();
}
