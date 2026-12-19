import type { Mission, RunResult } from './types';

export type MissionRunner = (mission: Mission, code: string) => Promise<RunResult | null>;

/**
 * Runs code in a worker. A newer run replaces one that is still going (it
 * resolves to null), so typing on never waits for an old, slow version.
 */
export function createWorkerRunner(
  create: () => Worker = () =>
    new Worker(new URL('./mission.worker.js', import.meta.url), { type: 'module' }),
): { run: MissionRunner; dispose: () => void } {
  let worker: Worker | null = null;
  let current: { id: number; settle: (r: RunResult | null, error?: Error) => void } | null = null;
  let lastId = 0;

  const stop = () => {
    worker?.terminate();
    worker = null;
    current?.settle(null);
    current = null;
  };

  return {
    run: (mission, code) => {
      if (current) stop();
      if (!worker) {
        worker = create();
        worker.onmessage = (event: MessageEvent) => {
          const reply = event.data as { id: number; result?: RunResult; error?: string };
          if (reply.id !== current?.id) return;
          const { settle } = current;
          current = null;
          if (reply.result) settle(reply.result);
          else settle(null, new Error(reply.error ?? 'The run failed.'));
        };
        worker.onerror = (event) => {
          const failed = current;
          current = null;
          worker?.terminate();
          worker = null;
          failed?.settle(null, new Error(event.message || 'The code runner did not start.'));
        };
      }
      const id = ++lastId;
      return new Promise((resolve, reject) => {
        current = { id, settle: (r, error) => (error ? reject(error) : resolve(r)) };
        worker!.postMessage({
          id,
          mission: { tests: mission.tests, silver: mission.silver },
          code,
        });
      });
    },
    dispose: stop,
  };
}
