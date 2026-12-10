import { Browser } from '@wailsio/runtime';
import { Service, type CreateOptions, type Info, type Shell, type Snapshot } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/terminal';
import { isDesktop } from './runtime';

export type { CreateOptions, Info, Shell, Snapshot };

export async function listShells(): Promise<Shell[]> {
  return isDesktop() ? ((await Service.Shells()) ?? []) : [];
}

export async function listTerminals(): Promise<Info[]> {
  return isDesktop() ? ((await Service.List()) ?? []) : [];
}

export async function createTerminal(options: CreateOptions): Promise<Info> {
  if (!isDesktop()) throw new Error('Terminals are available in the desktop app only');
  return Service.Create(options);
}

export async function snapshotTerminal(id: string): Promise<Snapshot> {
  return isDesktop() ? Service.Snapshot(id) : { data: '', seq: 0, cols: 0, rows: 0 };
}

export async function writeTerminal(id: string, data: string): Promise<void> {
  if (isDesktop()) await Service.Write(id, data);
}

export async function resizeTerminal(id: string, cols: number, rows: number): Promise<void> {
  if (isDesktop()) await Service.Resize(id, cols, rows);
}

export async function renameTerminal(id: string, title: string): Promise<void> {
  if (isDesktop()) await Service.Rename(id, title);
}

export async function killTerminal(id: string): Promise<void> {
  if (isDesktop()) await Service.Kill(id);
}

export async function ackTerminal(id: string, seq: number): Promise<void> {
  if (isDesktop()) await Service.Ack(id, seq);
}

export function openLink(url: string): void {
  if (isDesktop()) void Browser.OpenURL(url);
  else window.open(url, '_blank', 'noopener,noreferrer');
}
