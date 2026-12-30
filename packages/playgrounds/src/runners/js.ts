import type { CheckRun, Plugin, Step } from '../format';
import type { JsStep } from '../js/engine';

import { latestOnly, stoppedRun, type PluginRunner, type RunnerOptions } from './types';
import { TimeoutError, WorkerRpc } from './worker-rpc';

export const defaultJsWorker = () =>
  new Worker(new URL('./js.worker.js', import.meta.url), { type: 'module', name: 'playground-js' });

export const JS_TOO_SLOW =
  'Stopped: your code ran for too long. Is there an endless loop, or a promise that never resolves?';

export const toJsStep = (step: Step): JsStep => ({
  id: step.id,
  key: step.key,
  title: step.title,
  check: step.check ?? { type: 'lib' },
  lang: step.lang,
  starter: step.starter,
  solution: step.solution,
  checks: step.checks,
  extra: step.extra,
});

/** wasm-js: QuickJS in a worker; the worker is killed if QuickJS's own limit did not stop a run. */
export function createJsRunner(plugin: Plugin, options: RunnerOptions = {}): PluginRunner {
  const timeoutMs = plugin.manifest.runtime.timeoutMs ?? 8_000;
  const code = {
    lib: plugin.files[plugin.manifest.runtime.lib ?? ''],
    checkLib: plugin.files[plugin.manifest.runtime.checkLib ?? ''],
    typesLib: plugin.manifest.runtime.typecheck
      ? plugin.files[plugin.manifest.runtime.typecheck]
      : undefined,
  };
  const rpc = new WorkerRpc({
    create: options.createWorker ?? defaultJsWorker,
    init: async (r) => {
      options.onStatus?.({ state: 'starting', message: 'Starting the code runner…' });
      await r.sendRaw({ op: 'init', code, timeoutMs }, 30_000);
      options.onStatus?.({ state: 'ready' });
    },
  });

  const run = async (step: Step, source: string): Promise<CheckRun> => {
    const started = Date.now();
    try {
      await rpc.ensure();
      // QuickJS stops itself at timeoutMs; the extra margin only catches a stuck worker.
      return await rpc.call<CheckRun>(
        { op: 'check', step: toJsStep(step), code: source },
        timeoutMs + 4_000,
      );
    } catch (e) {
      if (e instanceof TimeoutError) return stoppedRun(JS_TOO_SLOW, Date.now() - started);
      return stoppedRun(`The code runner stopped: ${(e as Error).message}`, Date.now() - started);
    }
  };

  return {
    check: latestOnly(run),
    warm() {
      void rpc.ensure().catch(() => undefined);
    },
    dispose() {
      rpc.kill();
    },
  };
}
