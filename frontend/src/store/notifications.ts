import { create } from 'zustand';
import type { ToastKind } from '../ui';

export interface Notification {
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

export function notify(kind: ToastKind, title: string, message?: string): void {
  const id = nextId++;
  useNotifications.setState((state) => ({ items: [...state.items, { id, kind, title, message }] }));
  window.setTimeout(() => dismissNotification(id), LIFETIME_MS);
}
