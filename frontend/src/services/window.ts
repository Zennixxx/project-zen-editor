import { Application, Window } from '@wailsio/runtime';
import { Service } from '../../bindings/github.com/Zennixxx/project-zen-editor/internal/window';
import { isDesktop } from './runtime';

export interface PopoutParams {
  windowId: string;
  panel: string;
  title: string;
}

/** The popout this frontend instance renders, or null for the main window. */
export function popoutParams(): PopoutParams | null {
  const query = new URLSearchParams(location.search);
  const windowId = query.get('window');
  const panel = query.get('panel');
  if (!windowId || !panel) return null;
  return { windowId, panel, title: query.get('title') ?? panel };
}

export const minimiseWindow = (): void => {
  if (isDesktop()) void Window.Minimise();
};

export const toggleMaximiseWindow = (): void => {
  if (isDesktop()) void Window.ToggleMaximise();
};

const beforeClose = new Set<() => Promise<void>>();

/** Registers work that must finish before this window goes away. */
export function onBeforeClose(task: () => Promise<void>): () => void {
  beforeClose.add(task);
  return () => beforeClose.delete(task);
}

export async function runBeforeClose(): Promise<void> {
  await Promise.allSettled([...beforeClose].map((task) => task()));
}

export const closeWindow = (): void => {
  if (isDesktop()) void runBeforeClose().then(() => Window.Close());
};

export const quitApp = (): void => {
  if (isDesktop()) void runBeforeClose().then(() => Application.Quit());
};

/** Views currently living in their own windows. */
export async function detachedPanels(): Promise<string[]> {
  if (!isDesktop()) return [];
  return ((await Service.Popouts()) ?? []).map((popout) => popout.panel);
}

/** Returns false outside the desktop app, where no second window can exist. */
export async function openPopout(panel: string, title: string, at?: { x: number; y: number }): Promise<boolean> {
  if (!isDesktop()) return false;
  await Service.OpenPopout(panel, title, at?.x ?? null, at?.y ?? null);
  return true;
}

export async function dockBack(panel: string): Promise<void> {
  if (isDesktop()) await Service.DockBack(panel);
}
