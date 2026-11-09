import { Events } from '@wailsio/runtime';
import { isDesktop } from './runtime';

/** Keep in sync with internal/events/events.go. */
export const EVENTS = {
  settingsChanged: 'settings:changed',
  viewDocked: 'window:view-docked',
} as const;

export interface EventPayloads {
  [EVENTS.settingsChanged]: undefined;
  [EVENTS.viewDocked]: { panel: string };
}

/** Subscribes to a backend event and returns the unsubscribe function. */
export function onEvent<K extends keyof EventPayloads>(name: K, listener: (data: EventPayloads[K]) => void): () => void {
  if (!isDesktop()) return () => undefined;
  return Events.On(name as string, (event: { data: unknown }) => listener(event.data as EventPayloads[K]));
}
