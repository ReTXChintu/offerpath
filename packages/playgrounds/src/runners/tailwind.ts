import type { PageSource } from '../dom/files';
import type { TailwindResult } from '../tailwind/compile';

import { TimeoutError, WorkerRpc } from './worker-rpc';

export const TAILWIND_TIMEOUT_MS = 6_000;
export const TAILWIND_TOO_SLOW =
  'Stopped: Tailwind took too long to compile this. Does a @source inline(…) ask for a very long list?';

export interface TailwindService {
  /** Compiles a page's Tailwind. Never rejects: a problem is the result's `error`. */
  compile(source: PageSource): Promise<TailwindResult>;
  /** Loads the compiler early. */
  warm(): void;
  /** This user is done; the worker stops with its last user. */
  release(): void;
}

const defaultWorker = () =>
  new Worker(new URL('./tailwind.worker.js', import.meta.url), {
    type: 'module',
    name: 'playground-tailwind',
  });

/** One worker, asked by the live preview and by the checks for the same page: it is compiled once. */
export function createTailwindService(create: () => Worker = defaultWorker) {
  let users = 0;
  let last: { key: string; result: Promise<TailwindResult> } | null = null;
  const rpc = new WorkerRpc({
    create,
    init: (r) => r.sendRaw<void>({ op: 'load' }, 30_000),
  });
  const run = async (source: PageSource): Promise<TailwindResult> => {
    try {
      return await rpc.call<TailwindResult>({ op: 'compile', source }, TAILWIND_TIMEOUT_MS);
    } catch (e) {
      // The worker is gone, not the page wrong: ask again next time.
      last = null;
      const error =
        e instanceof TimeoutError
          ? TAILWIND_TOO_SLOW
          : `The Tailwind compiler stopped: ${(e as Error).message}`;
      return { css: '', error, unknown: [] };
    }
  };
  return {
    use(): TailwindService {
      users++;
      let mine = true;
      return {
        compile(source) {
          const key = JSON.stringify([source.html, source.css, source.files, source.given]);
          if (last?.key !== key) last = { key, result: run(source) };
          return last.result;
        },
        warm() {
          void rpc.ensure().catch(() => undefined);
        },
        release() {
          if (!mine) return;
          mine = false;
          if (--users > 0) return;
          last = null;
          rpc.kill();
        },
      };
    },
  };
}

let shared: ReturnType<typeof createTailwindService> | null = null;
/** The app's one Tailwind compiler. Call `release()` when done. */
export const acquireTailwind = (): TailwindService => (shared ??= createTailwindService()).use();
