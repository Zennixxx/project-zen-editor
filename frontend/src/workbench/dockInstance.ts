import type { Dock } from './Dock';

let current: Dock | null = null;

export function setDock(dock: Dock): void {
  current = dock;
}

/** The main window's dock; null until the layout has been created. */
export function getDock(): Dock | null {
  return current;
}
