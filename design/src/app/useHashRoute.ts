import { useSyncExternalStore } from 'react';

function subscribe(callback: () => void): () => void {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

function getSnapshot(): string {
  return window.location.hash.replace(/^#\/?/, '');
}

/** Current route id from `/#/<id>`; empty string for the gallery index. */
export function useHashRoute(): string {
  return useSyncExternalStore(subscribe, getSnapshot);
}
