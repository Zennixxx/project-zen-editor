import { create } from 'zustand';
import type { ToastKind } from '../ui';

export interface NotificationAction {
  label: string;
  primary?: boolean;
  /** The toast closes before this runs. */
  run: () => void;
}

export interface NotifyOptions {
  actions?: NotificationAction[];
  /** Shown in a monospace box under the message. */
  code?: string;
  /** Stays until dismissed. */
  sticky?: boolean;
}

export interface Notification extends NotifyOptions {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}

const LIFETIME_MS = 6000;

export const useNotifications = create<{ items: Notification[] }>(() => ({ items: [] }));

let nextId = 1;

export function dismissNotification(id: number): void {
  useNotifications.setState((state) => ({ items: state.items.filter((item) => item.id !== id) }));
}

export function notify(kind: ToastKind, title: string, message?: string, options: NotifyOptions = {}): number {
  const id = nextId++;
  useNotifications.setState((state) => ({ items: [...state.items, { id, kind, title, message, ...options }] }));
  if (!options.sticky) window.setTimeout(() => dismissNotification(id), LIFETIME_MS);
  return id;
}
