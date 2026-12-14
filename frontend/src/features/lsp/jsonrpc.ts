export const REQUEST_CANCELLED = -32800;
export const METHOD_NOT_FOUND = -32601;
const INTERNAL_ERROR = -32603;

export class ResponseError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: unknown,
  ) {
    super(message);
  }
}

/** The part of Monaco's CancellationToken that requests need. */
export interface Cancellation {
  isCancellationRequested: boolean;
  onCancellationRequested: (listener: () => void) => { dispose: () => void };
}

interface Message {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: unknown;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: ResponseError) => void;
  method: string;
}

export type RequestHandler = (params: unknown) => unknown | Promise<unknown>;
export type NotificationHandler = (params: unknown) => void;

/** JSON-RPC 2.0 over whole messages; the framing is the transport's job. */
export class Connection {
  private nextId = 1;
  private readonly pending = new Map<number | string, Pending>();
  private readonly requestHandlers = new Map<string, RequestHandler>();
  private readonly notificationHandlers = new Map<string, NotificationHandler>();
  private closed = false;

  constructor(private readonly write: (text: string) => void) {}

  onRequest(method: string, handler: RequestHandler): void {
    this.requestHandlers.set(method, handler);
  }

  onNotification(method: string, handler: NotificationHandler): void {
    this.notificationHandlers.set(method, handler);
  }

  notify(method: string, params?: unknown): void {
    if (!this.closed) this.send({ jsonrpc: '2.0', method, params });
  }

  request<T>(method: string, params?: unknown, cancellation?: Cancellation): Promise<T> {
    if (this.closed) return Promise.reject(new ResponseError(REQUEST_CANCELLED, 'Connection closed'));
    if (cancellation?.isCancellationRequested) return Promise.reject(new ResponseError(REQUEST_CANCELLED, 'Request cancelled'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const listener = cancellation?.onCancellationRequested(() => {
        if (!this.pending.delete(id)) return;
        this.notify('$/cancelRequest', { id });
        reject(new ResponseError(REQUEST_CANCELLED, 'Request cancelled'));
      });
      this.pending.set(id, {
        method,
        resolve: (value) => {
          listener?.dispose();
          resolve(value as T);
        },
        reject: (error) => {
          listener?.dispose();
          reject(error);
        },
      });
      this.send({ jsonrpc: '2.0', id, method, params });
    });
  }

  /** Feeds one message from the server. */
  receive(text: string): void {
    if (this.closed) return;
    let message: Message;
    try {
      message = JSON.parse(text) as Message;
    } catch {
      return;
    }
    if (message.method !== undefined) {
      if (message.id === undefined || message.id === null) this.notificationHandlers.get(message.method)?.(message.params);
      else void this.answer(message.id, message.method, message.params);
      return;
    }
    if (message.id === undefined || message.id === null) return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    if (message.error) pending.reject(new ResponseError(message.error.code, message.error.message, message.error.data));
    else pending.resolve(message.result ?? null);
  }

  /** Rejects what is still waiting and ignores everything afterwards. */
  dispose(): void {
    this.closed = true;
    for (const pending of this.pending.values()) pending.reject(new ResponseError(REQUEST_CANCELLED, `${pending.method} cancelled: connection closed`));
    this.pending.clear();
  }

  private async answer(id: number | string, method: string, params: unknown): Promise<void> {
    const handler = this.requestHandlers.get(method);
    if (!handler) {
      this.send({ jsonrpc: '2.0', id, error: { code: METHOD_NOT_FOUND, message: `Method not found: ${method}` } });
      return;
    }
    try {
      const result = await handler(params);
      if (!this.closed) this.send({ jsonrpc: '2.0', id, result: result ?? null });
    } catch (error) {
      const code = error instanceof ResponseError ? error.code : INTERNAL_ERROR;
      if (!this.closed) this.send({ jsonrpc: '2.0', id, error: { code, message: error instanceof Error ? error.message : String(error) } });
    }
  }

  private send(message: Message): void {
    this.write(JSON.stringify(message));
  }
}
