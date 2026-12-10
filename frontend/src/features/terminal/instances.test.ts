import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Snapshot } from '../../services/terminal';

const h = vi.hoisted(() => {
  const state = {
    ops: [] as string[],
    terms: [] as FakeTerminal[],
    fitSize: { cols: 70, rows: 20 },
    snapshots: new Map<string, (snapshot: Snapshot) => void>(),
    resizes: [] as [string, number, number][],
  };

  class FakeTerminal {
    cols = 80;
    rows = 24;
    opened = 0;
    options: Record<string, unknown> = {};
    unicode = { activeVersion: '' };
    constructor() {
      state.terms.push(this);
    }
    loadAddon(addon: { activate?: (term: FakeTerminal) => void }) {
      addon.activate?.(this);
    }
    open() {
      this.opened += 1;
      state.ops.push('open');
    }
    write(data: string, callback?: () => void) {
      state.ops.push(`write ${data}`);
      callback?.();
    }
    resize(cols: number, rows: number) {
      this.cols = cols;
      this.rows = rows;
      state.ops.push(`resize ${cols}x${rows}`);
    }
    attachCustomKeyEventHandler() {}
    onData() {}
    refresh() {}
    dispose() {}
  }

  class FakeFit {
    term: FakeTerminal | null = null;
    activate(term: FakeTerminal) {
      this.term = term;
    }
    fit() {
      this.term?.resize(state.fitSize.cols, state.fitSize.rows);
    }
    proposeDimensions() {
      return state.fitSize;
    }
  }

  return { state, FakeTerminal, FakeFit };
});

vi.mock('@xterm/xterm', () => ({ Terminal: h.FakeTerminal }));
vi.mock('@xterm/xterm/css/xterm.css', () => ({}));
vi.mock('./terminal.css', () => ({}));
vi.mock('@xterm/addon-fit', () => ({ FitAddon: h.FakeFit }));
vi.mock('@xterm/addon-search', () => ({ SearchAddon: class {} }));
vi.mock('@xterm/addon-unicode11', () => ({ Unicode11Addon: class {} }));
vi.mock('@xterm/addon-web-links', () => ({ WebLinksAddon: class {} }));
vi.mock('@xterm/addon-webgl', () => ({
  WebglAddon: class {
    onContextLoss() {}
    dispose() {}
  },
}));
vi.mock('../../services/files', () => ({ copyText: vi.fn(), readClipboardText: vi.fn() }));
vi.mock('../../services/terminal', () => ({
  ackTerminal: vi.fn(() => Promise.resolve()),
  openLink: vi.fn(),
  writeTerminal: vi.fn(() => Promise.resolve()),
  resizeTerminal: vi.fn((id: string, cols: number, rows: number) => {
    h.state.resizes.push([id, cols, rows]);
    return Promise.resolve();
  }),
  snapshotTerminal: vi.fn((id: string) => new Promise<Snapshot>((resolve) => h.state.snapshots.set(id, resolve))),
}));

import { attachInstance, disposeInstance, ensureInstance, getInstance, type TerminalInstance } from './instances';

class FakeElement {
  className = '';
  style = { cssText: '' };
  parentElement: FakeElement | null = null;
  clientWidth = 0;
  clientHeight = 0;
  append(child: FakeElement) {
    child.parentElement = this;
  }
  remove() {
    this.parentElement = null;
  }
}

let observers: (() => void)[] = [];

const container = (width: number, height: number): HTMLElement => Object.assign(new FakeElement(), { clientWidth: width, clientHeight: height }) as unknown as HTMLElement;
const term = (instance: TerminalInstance): InstanceType<typeof h.FakeTerminal> => instance.term as unknown as InstanceType<typeof h.FakeTerminal>;
const flush = async () => {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
};
const resolveSnapshot = async (id: string, snapshot: Snapshot) => {
  h.state.snapshots.get(id)?.(snapshot);
  await flush();
};

const hooks = { onFind: () => undefined };
const ids = ['a', 'b', 'c', 'd'];

beforeEach(() => {
  vi.useFakeTimers();
  h.state.ops = [];
  h.state.resizes = [];
  h.state.snapshots.clear();
  h.state.fitSize = { cols: 70, rows: 20 };
  observers = [];
  vi.stubGlobal('navigator', { userAgent: 'test' });
  vi.stubGlobal('document', { createElement: () => new FakeElement() });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        observers.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  ids.forEach(disposeInstance);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('terminal instance lifecycle', () => {
  it('replays a snapshot at its own size before fitting, when the view mounts after the session exists', async () => {
    ensureInstance('a', hooks);
    await resolveSnapshot('a', { data: 'hello', seq: 3, cols: 40, rows: 10 });
    expect(h.state.ops).toEqual(['resize 40x10', 'write hello', 'write ']);
    expect(term(getInstance('a')!).opened).toBe(0);

    attachInstance('a', container(600, 300));
    expect(term(getInstance('a')!).opened).toBe(1);
    expect(h.state.ops.slice(3)).toEqual(['open', 'resize 70x20']);
    await vi.advanceTimersByTimeAsync(100);
    expect(h.state.resizes).toEqual([['a', 70, 20]]);
  });

  it('opens on attach but waits for the snapshot before fitting', async () => {
    ensureInstance('b', hooks);
    attachInstance('b', container(600, 300));
    expect(term(getInstance('b')!).opened).toBe(1);
    expect(h.state.ops).toEqual(['open']);
    expect(h.state.resizes).toEqual([]);

    await resolveSnapshot('b', { data: 'prompt', seq: 1, cols: 80, rows: 24 });
    expect(h.state.ops.indexOf('write prompt')).toBeLessThan(h.state.ops.indexOf('resize 70x20'));
    await vi.advanceTimersByTimeAsync(100);
    expect(h.state.resizes).toEqual([['b', 70, 20]]);
  });

  it('does not resize the backend when the fitted size equals the snapshot size', async () => {
    h.state.fitSize = { cols: 40, rows: 10 };
    ensureInstance('c', hooks);
    attachInstance('c', container(600, 300));
    await resolveSnapshot('c', { data: 'x', seq: 1, cols: 40, rows: 10 });
    await vi.advanceTimersByTimeAsync(100);
    expect(h.state.resizes).toEqual([]);
  });

  it('opens only once the container has a size', async () => {
    ensureInstance('d', hooks);
    await resolveSnapshot('d', { data: '', seq: 0, cols: 0, rows: 0 });
    const host = container(0, 0);
    attachInstance('d', host);
    expect(term(getInstance('d')!).opened).toBe(0);

    Object.assign(host, { clientWidth: 500, clientHeight: 200 });
    observers.forEach((notify) => notify());
    expect(term(getInstance('d')!).opened).toBe(1);
    expect(h.state.resizes).toEqual([['d', 70, 20]]);
  });
});
