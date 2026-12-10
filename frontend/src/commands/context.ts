import { create } from 'zustand';
import { VIEWS } from '../workbench/views';
import type { Context, ContextValue } from './when';

/** `data-view` of editor tabs, which are not entries of the view registry. */
export const FILE_VIEW = 'file';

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
    const zone = id === FILE_VIEW ? 'editor' : id ? VIEWS[id]?.zone : undefined;
    const target = event.target;
    // Monaco types into a hidden textarea, which must not count as a text field.
    const inMonaco = target instanceof Element && target.closest('.monaco-editor') !== null;
    useContextKeys.setState({
      editorFocus: zone === 'editor',
      editorTextFocus: inMonaco,
      sidebarFocus: zone === 'sidebar',
      panelFocus: zone === 'panel',
      agentFocus: zone === 'agent',
      // Only the xterm itself counts, not the tab strip or the find box of the same view.
      terminalFocus: id === 'terminal' && target instanceof Element && target.closest('.xterm') !== null,
      inputFocus: !inMonaco && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement),
    });
  };
  document.addEventListener('focusin', update);
  return () => document.removeEventListener('focusin', update);
}
