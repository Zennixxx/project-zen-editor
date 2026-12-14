import { Connection } from './jsonrpc';

export interface MessageEvent {
  id: string;
  generation: number;
  message: string;
}

export interface TransportIO {
  send: (id: string, message: string) => Promise<void>;
  subscribe: (listener: (event: MessageEvent) => void) => () => void;
}

/** The message text when an event belongs to this server process, otherwise null. */
export function messageFor(event: MessageEvent, id: string, generation: number): string | null {
  return event.id === id && event.generation === generation ? event.message : null;
}

export interface Transport {
  connection: Connection;
  dispose: () => void;
}

/** A connection bound to one server process: writes go to `send`, reads are the events of that id and generation. */
export function createTransport(id: string, generation: number, io: TransportIO, onError: (error: unknown) => void): Transport {
  const connection = new Connection((text) => void io.send(id, text).catch(onError));
  const unsubscribe = io.subscribe((event) => {
    const text = messageFor(event, id, generation);
    if (text !== null) connection.receive(text);
  });
  return {
    connection,
    dispose: () => {
      unsubscribe();
      connection.dispose();
    },
  };
}
