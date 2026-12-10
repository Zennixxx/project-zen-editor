import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { Unicode11Addon } from '@xterm/addon-unicode11';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { WebglAddon } from '@xterm/addon-webgl';
import { Terminal, type ITerminalOptions } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { copyText, readClipboardText } from '../../services/files';
import { ackTerminal, openLink, resizeTerminal, snapshotTerminal, writeTerminal, type Snapshot } from '../../services/terminal';
import { CODE_FONT_STACK } from '../../theme/fonts';
import type { TokenMap } from '../../theme/tokens';
import { AckThrottle } from './ack';
import { SessionFeed, type Chunk } from './replay';
import './terminal.css';
import { buildSearchDecorations, buildXtermTheme, type SearchDecorations } from './xtermTheme';

const ACK_INTERVAL_MS = 16;
const RESIZE_DEBOUNCE_MS = 60;
const SCROLLBACK = 10000;
const LINE_HEIGHT = 1.3;
const FALLBACK_FONT_SIZE = 14;
// Reflow on resize is only trusted with a modern ConPTY, which every supported Windows has.
const CONPTY_BUILD = 22000;

export interface InstanceHooks {
  onFind: () => void;
}

export interface TerminalInstance {
  readonly id: string;
  readonly term: Terminal;
  readonly search: SearchAddon;
  readonly element: HTMLDivElement;
}

interface Entry extends TerminalInstance {
  fit: FitAddon;
  feed: SessionFeed;
  ack: AckThrottle;
  /** True once the replayed snapshot is on screen; fitting earlier would reflow it against a wrong size. */
  synced: boolean;
  opened: boolean;
  webgl: WebglAddon | null;
  container: HTMLElement | null;
  observer: ResizeObserver | null;
  sentSize: { cols: number; rows: number } | null;
  resizeTimer: ReturnType<typeof setTimeout> | undefined;
  exitCode: number | null;
  exitWritten: boolean;
}

const entries = new Map<string, Entry>();
let appearance: { tokens: TokenMap; fontSize: number } | null = null;

const ignore = (): void => undefined;

export function searchDecorations(): SearchDecorations | undefined {
  return appearance ? buildSearchDecorations(appearance.tokens) : undefined;
}

function writeChunk(entry: Entry, chunk: Chunk): void {
  entry.term.write(chunk.data, () => entry.ack.processed(chunk.seq));
}

function flushExit(entry: Entry): void {
  if (entry.exitCode === null || entry.exitWritten || !entry.feed.started) return;
  entry.exitWritten = true;
  const colour = entry.exitCode === 0 ? '90' : '31';
  entry.term.write(`\r\n\x1b[${colour}mProcess finished with exit code ${entry.exitCode}\x1b[0m\r\n`);
}

function installKeys(entry: Entry, hooks: InstanceHooks): void {
  const { term, id } = entry;
  const paste = () =>
    void readClipboardText()
      .then((text) => text && term.paste(text))
      .catch(ignore);
  term.attachCustomKeyEventHandler((event) => {
    if (event.type !== 'keydown') return true;
    const primary = event.ctrlKey || event.metaKey;
    if (!primary || event.altKey) return true;
    if (event.code === 'KeyC' && term.hasSelection()) {
      event.preventDefault();
      void copyText(term.getSelection()).catch(ignore);
      if (!event.shiftKey) term.clearSelection();
      return false;
    }
    if (event.code === 'KeyV') {
      event.preventDefault();
      paste();
      return false;
    }
    if (event.code === 'KeyF' && !event.shiftKey) {
      event.preventDefault();
      hooks.onFind();
      return false;
    }
    return true;
  });
  term.onData((data) => void writeTerminal(id, data).catch(ignore));
}

function terminalOptions(): ITerminalOptions {
  return {
    allowProposedApi: true,
    fontFamily: CODE_FONT_STACK,
    fontSize: appearance?.fontSize ?? FALLBACK_FONT_SIZE,
    lineHeight: LINE_HEIGHT,
    cursorBlink: true,
    scrollback: SCROLLBACK,
    theme: appearance ? buildXtermTheme(appearance.tokens) : undefined,
    windowsPty: navigator.userAgent.includes('Windows') ? { backend: 'conpty', buildNumber: CONPTY_BUILD } : undefined,
  };
}

function create(id: string, hooks: InstanceHooks): Entry {
  const term = new Terminal(terminalOptions());
  const fit = new FitAddon();
  const search = new SearchAddon();
  term.loadAddon(fit);
  term.loadAddon(search);
  term.loadAddon(new Unicode11Addon());
  term.unicode.activeVersion = '11';
  term.loadAddon(new WebLinksAddon((_event, uri) => openLink(uri)));

  const element = document.createElement('div');
  element.className = 'zen-term';

  const entry: Entry = {
    id,
    term,
    search,
    element,
    fit,
    feed: new SessionFeed((chunk) => writeChunk(entry, chunk)),
    ack: new AckThrottle((seq) => void ackTerminal(id, seq).catch(ignore), ACK_INTERVAL_MS),
    synced: false,
    opened: false,
    webgl: null,
    container: null,
    observer: null,
    sentSize: null,
    resizeTimer: undefined,
    exitCode: null,
    exitWritten: false,
  };
  installKeys(entry, hooks);

  void snapshotTerminal(id)
    .catch((): Snapshot => ({ data: '', seq: 0, cols: 0, rows: 0 }))
    .then((snapshot) => {
      if (entries.get(id) !== entry) return;
      // The snapshot was recorded at the backend's size, so replay it at that size and let the later fit reflow it.
      if (snapshot.cols > 0 && snapshot.rows > 0) {
        term.resize(snapshot.cols, snapshot.rows);
        entry.sentSize = { cols: snapshot.cols, rows: snapshot.rows };
      }
      entry.feed.start(snapshot);
      term.write('', () => {
        entry.synced = true;
        syncSize(entry);
      });
      flushExit(entry);
    });
  return entry;
}

/** The xterm of a session, created on first use and kept for the life of the session. */
export function ensureInstance(id: string, hooks: InstanceHooks): TerminalInstance {
  let entry = entries.get(id);
  if (!entry) {
    entry = create(id, hooks);
    entries.set(id, entry);
  }
  return entry;
}

export const getInstance = (id: string): TerminalInstance | undefined => entries.get(id);

export function disposeInstance(id: string): void {
  const entry = entries.get(id);
  if (!entry) return;
  entries.delete(id);
  clearTimeout(entry.resizeTimer);
  entry.observer?.disconnect();
  entry.ack.dispose();
  entry.term.dispose();
  entry.element.remove();
}

export function feedData(id: string, chunk: Chunk): void {
  entries.get(id)?.feed.push(chunk);
}

export function markExited(id: string, code: number): void {
  const entry = entries.get(id);
  if (!entry) return;
  entry.exitCode = code;
  flushExit(entry);
}

function loadWebgl(entry: Entry): void {
  try {
    const webgl = new WebglAddon();
    webgl.onContextLoss(() => {
      webgl.dispose();
      entry.webgl = null;
    });
    entry.term.loadAddon(webgl);
    entry.webgl = webgl;
  } catch {
    entry.webgl = null;
  }
}

function pushSize(entry: Entry): void {
  const { cols, rows } = entry.term;
  if (entry.sentSize?.cols === cols && entry.sentSize.rows === rows) return;
  const first = entry.sentSize === null;
  entry.sentSize = { cols, rows };
  clearTimeout(entry.resizeTimer);
  const send = () => void resizeTerminal(entry.id, cols, rows).catch(ignore);
  if (first) send();
  else entry.resizeTimer = setTimeout(send, RESIZE_DEBOUNCE_MS);
}

function openTerminal(entry: Entry): void {
  if (entry.opened) return;
  entry.term.open(entry.element);
  loadWebgl(entry);
  entry.opened = true;
}

/** Opens (once the container has a real size, so cell metrics are measurable) and fits the terminal. */
function syncSize(entry: Entry): void {
  const container = entry.container;
  if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;
  openTerminal(entry);
  if (!entry.synced) return;
  entry.fit.fit();
  pushSize(entry);
}

/** Shows the session's terminal inside `container`; the xterm is opened once and its element is moved afterwards. */
export function attachInstance(id: string, container: HTMLElement): void {
  const entry = entries.get(id);
  if (!entry) return;
  entry.container = container;
  if (entry.element.parentElement !== container) container.append(entry.element);
  entry.observer?.disconnect();
  entry.observer = new ResizeObserver(() => syncSize(entry));
  entry.observer.observe(container);
  syncSize(entry);
  if (entry.opened) entry.term.refresh(0, entry.term.rows - 1);
}

let viewport: HTMLElement | null = null;

/** The area that holds the panes; used to size a new session before it exists. */
export function setViewport(element: HTMLElement | null): void {
  viewport = element;
}

export const hasViewport = (): boolean => viewport !== null;

/** Columns and rows a pane would get when `panes` terminals share the viewport, measured with a throwaway xterm. */
export function measureSize(panes: number): { cols: number; rows: number } | null {
  if (!viewport || viewport.clientWidth === 0 || viewport.clientHeight === 0) return null;
  const probe = document.createElement('div');
  probe.className = 'zen-term';
  probe.style.cssText = `position:absolute;top:0;left:0;visibility:hidden;width:${Math.floor(viewport.clientWidth / panes)}px;height:${viewport.clientHeight}px`;
  viewport.append(probe);
  const term = new Terminal(terminalOptions());
  const fit = new FitAddon();
  try {
    term.loadAddon(fit);
    term.open(probe);
    const size = fit.proposeDimensions();
    return size && size.cols > 0 && size.rows > 0 ? { cols: size.cols, rows: size.rows } : null;
  } finally {
    term.dispose();
    probe.remove();
  }
}

export function detachInstance(id: string, container: HTMLElement): void {
  const entry = entries.get(id);
  if (entry?.container !== container) return;
  entry.observer?.disconnect();
  entry.observer = null;
  entry.container = null;
}

/** Applies the resolved theme and font size to every terminal, including the hidden ones. */
export function setAppearance(tokens: TokenMap, fontSize: number): void {
  appearance = { tokens, fontSize };
  const theme = buildXtermTheme(tokens);
  for (const entry of entries.values()) {
    entry.term.options.theme = theme;
    entry.term.options.fontSize = fontSize;
    syncSize(entry);
  }
}
