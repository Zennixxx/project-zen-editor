/** Sends the latest processed sequence number at most once per interval, trailing edge included. */
export class AckThrottle {
  private latest = 0;
  private sent = 0;
  private lastSentAt = Number.NEGATIVE_INFINITY;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly send: (seq: number) => void;
  private readonly intervalMs: number;

  constructor(send: (seq: number) => void, intervalMs: number) {
    this.send = send;
    this.intervalMs = intervalMs;
  }

  processed(seq: number): void {
    if (seq <= this.latest) return;
    this.latest = seq;
    if (this.timer !== undefined) return;
    const wait = this.lastSentAt + this.intervalMs - Date.now();
    if (wait <= 0) this.flush();
    else this.timer = setTimeout(() => this.flush(), wait);
  }

  flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.latest <= this.sent) return;
    this.sent = this.latest;
    this.lastSentAt = Date.now();
    this.send(this.latest);
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }
}
