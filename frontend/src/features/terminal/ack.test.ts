import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AckThrottle } from './ack';

describe('AckThrottle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('acks the first chunk immediately and batches the rest into the latest seq', () => {
    const sent: number[] = [];
    const ack = new AckThrottle((seq) => sent.push(seq), 16);
    ack.processed(1);
    ack.processed(2);
    ack.processed(3);
    expect(sent).toEqual([1]);
    vi.advanceTimersByTime(16);
    expect(sent).toEqual([1, 3]);
  });

  it('sends nothing more when nothing new was processed', () => {
    const sent: number[] = [];
    const ack = new AckThrottle((seq) => sent.push(seq), 16);
    ack.processed(5);
    ack.processed(5);
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([5]);
  });

  it('acks again right away once the interval has passed', () => {
    const sent: number[] = [];
    const ack = new AckThrottle((seq) => sent.push(seq), 16);
    ack.processed(1);
    vi.advanceTimersByTime(20);
    ack.processed(2);
    expect(sent).toEqual([1, 2]);
  });

  it('cancels a pending ack on dispose', () => {
    const sent: number[] = [];
    const ack = new AckThrottle((seq) => sent.push(seq), 16);
    ack.processed(1);
    ack.processed(2);
    ack.dispose();
    vi.advanceTimersByTime(100);
    expect(sent).toEqual([1]);
  });
});
