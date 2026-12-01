/**
 * Small priority queue for background chain reads (art verification).
 *
 * Local renders are on screen in milliseconds; the chain's own render is
 * fetched afterwards to confirm them. Those confirmations must never crowd
 * out the reads a page needs (rpc.ts allows 6 requests in flight overall),
 * so they run here at low concurrency. Lower priority numbers go first,
 * equal priorities in arrival order — tiles enqueue as they come into view,
 * so visible tiles are checked first. A job whose AbortSignal fires while it
 * still waits (React Query aborts when the tile unmounts) is dropped.
 */

interface Job {
  priority: number;
  seq: number;
  start: () => void;
}

export interface TaskQueue {
  run<T>(task: () => Promise<T>, priority?: number, signal?: AbortSignal): Promise<T>;
  readonly waiting: number;
  readonly active: number;
}

export function createTaskQueue(concurrency: number): TaskQueue {
  const jobs: Job[] = [];
  let active = 0;
  let seq = 0;

  const pump = () => {
    while (active < concurrency && jobs.length > 0) {
      const job = jobs.shift()!;
      active++;
      job.start();
    }
  };

  return {
    run<T>(task: () => Promise<T>, priority = 1, signal?: AbortSignal): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        if (signal?.aborted) {
          reject(signal.reason);
          return;
        }
        const onAbort = () => {
          const i = jobs.indexOf(job);
          if (i >= 0) {
            jobs.splice(i, 1);
            reject(signal!.reason);
          }
        };
        const job: Job = {
          priority,
          seq: seq++,
          start: () => {
            signal?.removeEventListener("abort", onAbort);
            Promise.resolve()
              .then(task)
              .then(resolve, reject)
              .finally(() => {
                active--;
                pump();
              });
          },
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        let at = jobs.findIndex((j) => j.priority > priority);
        if (at < 0) at = jobs.length;
        jobs.splice(at, 0, job);
        pump();
      });
    },
    get waiting() {
      return jobs.length;
    },
    get active() {
      return active;
    },
  };
}

/** Background chain renders that confirm local ones: two at a time. */
export const artVerifyQueue = createTaskQueue(2);

/** Bounded in-memory map that evicts the least recently used entry. */
export class Lru<K, V> {
  private readonly map = new Map<K, V>();
  constructor(private readonly max: number) {}
  get(key: K): V | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key: K, value: V): void {
    this.map.delete(key);
    this.map.set(key, value);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value as K);
  }
  get size(): number {
    return this.map.size;
  }
}
