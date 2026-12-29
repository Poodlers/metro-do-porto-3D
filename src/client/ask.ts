import type { Kind, Requests } from '../planner/worker.ts';

let worker: Worker | null = null;
let last = 0;
const waiting = new Map<number, { done(x: unknown): void; fail(e: Error): void }>();

/** Asks the Trip Planner's worker, which starts when first needed. */
export function ask<K extends Kind>(kind: K, question: Requests[K]['ask']): Promise<Requests[K]['answer']> {
  if (!worker) {
    worker = new Worker(new URL('../planner/worker.ts', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data }: MessageEvent<{ id: number; answer?: unknown; error?: string }>) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error !== undefined) w?.fail(new Error(data.error));
      else w?.done(data.answer);
    });
    worker.addEventListener('error', (e) => {
      for (const w of waiting.values()) w.fail(new Error(e.message));
      waiting.clear();
    });
  }
  const id = ++last;
  worker.postMessage({ id, kind, ask: question });
  return new Promise((done, fail) => waiting.set(id, { done: done as (x: unknown) => void, fail }));
}
