import { create } from 'zustand';
import type { LspProgress, LspServerStatus } from '../../services/events';
import type { Interpreter } from '../../services/lsp';

interface LspState {
  servers: Record<string, LspServerStatus>;
  /** Server ids in the order the backend lists them. */
  order: string[];
  /** Running work-done progress by `server:token`. */
  progress: Record<string, LspProgress>;
  interpreters: Interpreter[];
}

export const useLsp = create<LspState>(() => ({ servers: {}, order: [], progress: {}, interpreters: [] }));

export function setServers(list: LspServerStatus[]): void {
  useLsp.setState({ servers: Object.fromEntries(list.map((server) => [server.id, server])), order: list.map((server) => server.id) });
}

export function setServerStatus(status: LspServerStatus): void {
  useLsp.setState((state) => ({
    servers: { ...state.servers, [status.id]: status },
    order: state.order.includes(status.id) ? state.order : [...state.order, status.id],
  }));
}

export function setProgress(progress: LspProgress): void {
  useLsp.setState((state) => {
    const key = `${progress.server}:${progress.token}`;
    const next = { ...state.progress };
    if (progress.done) delete next[key];
    else next[key] = progress;
    return { progress: next };
  });
}

export function clearProgress(server: string): void {
  useLsp.setState((state) => ({ progress: Object.fromEntries(Object.entries(state.progress).filter(([, item]) => item.server !== server)) }));
}

export const serverLanguages = (server: LspServerStatus): string[] => server.languages ?? [];

/** Servers that handle a language, in backend order. */
export function serversFor(language: string): LspServerStatus[] {
  const { servers, order } = useLsp.getState();
  return order.flatMap((id) => {
    const server = servers[id];
    return server && serverLanguages(server).includes(language) ? [server] : [];
  });
}
