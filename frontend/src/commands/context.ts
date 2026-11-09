import { create } from 'zustand';
import { VIEWS } from '../workbench/views';
import type { Context, ContextValue } from './when';

export const useContextKeys = create<Context>(() => ({}));

export function setContext(key: string, value: ContextValue): void {
  useContextKeys.setState({ [key]: value });
}

function focusedView(target: EventTarget | null): string | undefined {
  return target instanceof Element ? (target.closest<HTMLElement>('[data-view]')?.dataset.view ?? undefined) : undefined;
}

/** Keeps the focus context keys in step with the DOM focus. Returns the cleanup function. */
export function trackFocusContext(): () => void {
  const update = (event: FocusEvent) => {
    const id = focusedView(event.target);
    const view = id ? VIEWS[id] : undefined;
    const target = event.target;
    useContextKeys.setState({
      editorFocus: view?.zone === 'editor',
      sidebarFocus: view?.zone === 'sidebar',
      panelFocus: view?.zone === 'panel',
      agentFocus: view?.zone === 'agent',
      terminalFocus: id === 'terminal',
      inputFocus: target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement,
    });
  };
  document.addEventListener('focusin', update);
  return () => document.removeEventListener('focusin', update);
}
