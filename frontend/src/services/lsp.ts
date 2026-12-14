import { Service, type Interpreter, type ServerStatus } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/lsp';
import { isDesktop } from './runtime';

export type { Interpreter, ServerStatus };
export type ServerState = 'stopped' | 'starting' | 'running' | 'restarting' | 'crashed' | 'missing';

const DESKTOP_ONLY = 'Language servers are available in the desktop app only';

function desktop<T>(call: () => Promise<T>): Promise<T> {
  return isDesktop() ? call() : Promise.reject(new Error(DESKTOP_ONLY));
}

export const lspServers = async (): Promise<ServerStatus[]> => (isDesktop() ? ((await Service.Servers()) ?? []) : []);
export const lspStart = (id: string): Promise<ServerStatus> => desktop(() => Service.Start(id));
export const lspStop = (id: string): Promise<void> => desktop(() => Service.Stop(id));
export const lspRestart = (id: string): Promise<void> => desktop(() => Service.Restart(id));
export const lspSend = (id: string, message: string): Promise<void> => desktop(() => Service.Send(id, message));
export const lspSetConfiguration = (settingsJSON: string): Promise<void> => desktop(() => Service.SetConfiguration(settingsJSON));
export const pythonInterpreters = async (): Promise<Interpreter[]> => (isDesktop() ? ((await Service.PythonInterpreters()) ?? []) : []);
export const dotnetProjects = async (): Promise<string[]> => (isDesktop() ? ((await Service.DotnetProjects()) ?? []) : []);
