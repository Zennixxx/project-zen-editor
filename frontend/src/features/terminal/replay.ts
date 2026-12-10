export interface Chunk {
  seq: number;
  data: string;
}

/**
 * Joins a session snapshot with the live output events of the same session.
 * Events that arrive while the snapshot is in flight are held back, and every chunk the
 * snapshot already contains is dropped, so each byte is written exactly once.
 */
export class SessionFeed {
  private pending: Chunk[] = [];
  private ready = false;
  private last = 0;
  private readonly write: (chunk: Chunk) => void;

  constructor(write: (chunk: Chunk) => void) {
    this.write = write;
  }

  get started(): boolean {
    return this.ready;
  }

  push(chunk: Chunk): void {
    if (this.ready) this.accept(chunk);
    else this.pending.push(chunk);
  }

  start(snapshot: Chunk): void {
    if (this.ready) return;
    this.last = snapshot.seq;
    if (snapshot.data) this.write(snapshot);
    this.ready = true;
    const held = this.pending;
    this.pending = [];
    held.forEach((chunk) => this.accept(chunk));
  }

  private accept(chunk: Chunk): void {
    if (chunk.seq <= this.last) return;
    this.last = chunk.seq;
    this.write(chunk);
  }
}
