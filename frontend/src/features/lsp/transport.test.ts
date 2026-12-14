import { describe, expect, it } from 'vitest';
import { REQUEST_CANCELLED, ResponseError } from './jsonrpc';
import { createTransport, messageFor, type MessageEvent, type TransportIO } from './transport';

function fakeIO() {
  const sent: string[] = [];
  const listeners = new Set<(event: MessageEvent) => void>();
  const io: TransportIO = {
    send: (_id, message) => {
      sent.push(message);
      return Promise.resolve();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const emit = (event: MessageEvent) => listeners.forEach((listener) => listener(event));
  return { io, sent, emit, listeners };
}

describe('messageFor', () => {
  it('matches id and generation only', () => {
    const event = { id: 'ruff', generation: 2, message: '{}' };
    expect(messageFor(event, 'ruff', 2)).toBe('{}');
    expect(messageFor(event, 'ruff', 1)).toBeNull();
    expect(messageFor(event, 'basedpyright', 2)).toBeNull();
  });
});

describe('createTransport', () => {
  it('answers a request with the response of the same generation', async () => {
    const { io, sent, emit } = fakeIO();
    const { connection } = createTransport('ruff', 2, io, () => undefined);
    const result = connection.request<{ ok: boolean }>('initialize', {});
    const request = JSON.parse(sent[0] ?? '{}') as { id: number; method: string };
    expect(request.method).toBe('initialize');
    emit({ id: 'ruff', generation: 1, message: JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { ok: false } }) });
    emit({ id: 'ruff', generation: 2, message: JSON.stringify({ jsonrpc: '2.0', id: request.id, result: { ok: true } }) });
    await expect(result).resolves.toEqual({ ok: true });
  });

  it('rejects server errors and pending requests on dispose', async () => {
    const { io, sent, emit, listeners } = fakeIO();
    const transport = createTransport('ruff', 1, io, () => undefined);
    const failing = transport.connection.request('a');
    const waiting = transport.connection.request('b');
    emit({ id: 'ruff', generation: 1, message: JSON.stringify({ jsonrpc: '2.0', id: 1, error: { code: -32602, message: 'bad' } }) });
    await expect(failing).rejects.toMatchObject({ code: -32602, message: 'bad' });
    transport.dispose();
    await expect(waiting).rejects.toBeInstanceOf(ResponseError);
    await expect(waiting).rejects.toMatchObject({ code: REQUEST_CANCELLED });
    expect(listeners.size).toBe(0);
    expect(sent).toHaveLength(2);
  });

  it('answers server requests and reports unknown ones', async () => {
    const { io, sent, emit } = fakeIO();
    const { connection } = createTransport('ruff', 1, io, () => undefined);
    connection.onRequest('workspace/ping', () => 'pong');
    emit({ id: 'ruff', generation: 1, message: JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'workspace/ping' }) });
    emit({ id: 'ruff', generation: 1, message: JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'unknown/method' }) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const replies = sent.map((text) => JSON.parse(text) as { id: number; result?: string; error?: { code: number } });
    expect(replies.find((reply) => reply.id === 7)?.result).toBe('pong');
    expect(replies.find((reply) => reply.id === 8)?.error?.code).toBe(-32601);
  });

  it('delivers notifications and cancels requests', async () => {
    const { io, sent, emit } = fakeIO();
    const { connection } = createTransport('ruff', 1, io, () => undefined);
    const seen: unknown[] = [];
    connection.onNotification('window/logMessage', (params) => seen.push(params));
    emit({ id: 'ruff', generation: 1, message: JSON.stringify({ jsonrpc: '2.0', method: 'window/logMessage', params: { message: 'hi' } }) });
    expect(seen).toEqual([{ message: 'hi' }]);

    let cancel = () => undefined as void;
    const token = { isCancellationRequested: false, onCancellationRequested: (listener: () => void) => ((cancel = listener), { dispose: () => undefined }) };
    const request = connection.request('textDocument/hover', {}, token);
    cancel();
    await expect(request).rejects.toMatchObject({ code: REQUEST_CANCELLED });
    expect(sent.some((text) => text.includes('$/cancelRequest'))).toBe(true);
  });

  it('survives malformed input', () => {
    const { io, emit } = fakeIO();
    createTransport('ruff', 1, io, () => undefined);
    expect(() => emit({ id: 'ruff', generation: 1, message: 'not json' })).not.toThrow();
  });
});
