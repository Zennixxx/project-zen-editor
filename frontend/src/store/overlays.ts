import type { ReactNode } from 'react';
import { create } from 'zustand';
import type { ButtonVariant, MenuEntry } from '../ui';

export interface DialogButton<T> {
  label: string;
  value: T;
  variant?: ButtonVariant;
}

interface DialogRequest {
  title: string;
  body: ReactNode;
  buttons: DialogButton<unknown>[];
  resolve: (value: unknown) => void;
}

export interface PickerItem {
  label: string;
  description?: string;
  detail?: string;
  icon?: ReactNode;
  /** Section header; shown above the first visible item of each group. */
  group?: string;
  run: () => void;
}

interface PickerRequest {
  placeholder: string;
  items: PickerItem[];
  active: number;
  /** An item built from the typed text, listed first when it returns one. */
  create?: (query: string) => PickerItem | null;
  empty?: string;
}

interface OverlayState {
  /** Dialogs wait in line; the first one is on screen. */
  dialogs: DialogRequest[];
  menu: { x: number; y: number; entries: MenuEntry[] } | null;
  picker: PickerRequest | null;
}

export const useOverlays = create<OverlayState>(() => ({ dialogs: [], menu: null, picker: null }));

/** Resolves with the chosen button's value, or `undefined` when the dialog is dismissed. */
export function showDialog<T>(title: string, body: ReactNode, buttons: DialogButton<T>[]): Promise<T | undefined> {
  return new Promise((resolve) => {
    const request: DialogRequest = { title, body, buttons, resolve: resolve as (value: unknown) => void };
    useOverlays.setState((state) => ({ dialogs: [...state.dialogs, request] }));
  });
}

export function resolveDialog(value: unknown): void {
  const [first, ...rest] = useOverlays.getState().dialogs;
  if (!first) return;
  useOverlays.setState({ dialogs: rest });
  first.resolve(value);
}

export function openContextMenu(x: number, y: number, entries: MenuEntry[]): void {
  useOverlays.setState({ menu: { x, y, entries } });
}

export function closeContextMenu(): void {
  useOverlays.setState({ menu: null });
}

export function openPicker(placeholder: string, items: PickerItem[], active = 0, options: Pick<PickerRequest, 'create' | 'empty'> = {}): void {
  useOverlays.setState({ picker: { placeholder, items, active, ...options } });
}

export function closePicker(): void {
  useOverlays.setState({ picker: null });
}
