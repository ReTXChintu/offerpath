import type { PageSource } from '../dom/files';
import type { PageHost } from '../dom/ops';
import { PageReader } from '../dom/reader';
import type { CheckRun, Plugin, Step } from '../format';
import { withTailwind } from '../tailwind/page';

import { defaultJsWorker, toJsStep } from './js';
import { acquireTailwind } from './tailwind';
import { latestOnly, stoppedRun, type PluginRunner, type RunnerOptions } from './types';
import { TimeoutError, WorkerRpc } from './worker-rpc';

export const PAGE_TOO_SLOW =
  'Stopped: checking the page took too long. Is the page very large, or does a check wait for something that never comes?';

type PageEvent = {
  type?: string;
  call?: number;
  method?: 'open' | 'call' | 'close';
  op?: string;
  args?: unknown[];
};

/**
 * dom: the learner's page is rendered by the browser engine the app itself
 * runs in, in hidden sandboxed frames (`dom/reader.ts`), and the plugin's
 * check script runs in QuickJS in a worker like any wasm-js check. The script
 * asks about the page through host functions; each question travels from
 * the worker to this page, where the DOM is, and the answer travels back.
 */
export function createDomRunner(plugin: Plugin, options: RunnerOptions = {}): PluginRunner {
  const timeoutMs = plugin.manifest.runtime.timeoutMs ?? 12_000;
  const code = { checkLib: plugin.files[plugin.manifest.runtime.checkLib ?? ''] };
  const reader: PageHost = options.pageHost ?? new PageReader(document);
  // Tailwind plugins: the page's CSS is compiled first, in a worker of its own.
  const tailwind =
    plugin.manifest.runtime.styles === 'tailwind' ? (options.tailwind ?? acquireTailwind()) : null;
  const page = tailwind ? withTailwind(reader, (source) => tailwind.compile(source)) : reader;

  const answer = (event: PageEvent) => {
    const { call, method, op, args = [] } = event;
    if (event.type !== 'page' || typeof call !== 'number') return;
    const done =
      method === 'open'
        ? page.open(args[0] as PageSource)
        : method === 'close'
          ? page.close()
          : page.call(String(op), args);
    done.then(
      (value) => rpc.post({ op: 'page-reply', call, ok: true, value }),
      (e: unknown) =>
        rpc.post({
          op: 'page-reply',
          call,
          ok: false,
          error: e instanceof Error ? e.message : String(e),
        }),
    );
  };

  const rpc: WorkerRpc = new WorkerRpc({
    create: options.createWorker ?? defaultJsWorker,
    init: async (r) => {
      options.onStatus?.({ state: 'starting', message: 'Starting the page checker…' });
      await r.sendRaw({ op: 'init', code, timeoutMs, page: true }, 30_000);
      options.onStatus?.({ state: 'ready' });
    },
    onEvent: (event) => answer(event as PageEvent),
  });

  const run = async (step: Step, source: string): Promise<CheckRun> => {
    const started = Date.now();
    try {
      await rpc.ensure();
      return await rpc.call<CheckRun>(
        { op: 'check', step: toJsStep(step), code: source },
        timeoutMs + 4_000,
      );
    } catch (e) {
      // A stopped worker never said "close": take its frames away here.
      await page.close().catch(() => undefined);
      if (e instanceof TimeoutError) return stoppedRun(PAGE_TOO_SLOW, Date.now() - started);
      return stoppedRun(`The page checker stopped: ${(e as Error).message}`, Date.now() - started);
    }
  };

  return {
    check: latestOnly(run),
    warm() {
      tailwind?.warm();
      void rpc.ensure().catch(() => undefined);
    },
    dispose() {
      rpc.kill();
      tailwind?.release();
      void page.close().catch(() => undefined);
    },
  };
}
