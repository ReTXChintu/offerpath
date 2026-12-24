import type { CheckRun, Plugin, Step } from '../format';
import type { NodeHost } from '../registry';

import { latestOnly, stoppedRun, type PluginRunner, type RunnerOptions } from './types';

/**
 * node: the desktop's Node helper runs the check in a child process
 * (docs/learn.md, "The Node helper"). The page sends the step and the code
 * through the Tauri command; the plugin's folder, harness and limits are
 * read on the Rust side from the installed plugin.
 */
export function createNodeRunner(
  plugin: Plugin,
  host: NodeHost,
  options: RunnerOptions = {},
): PluginRunner {
  const pluginId = plugin.manifest.id;
  let ready = false;
  const run = async (step: Step, code: string): Promise<CheckRun> => {
    const started = Date.now();
    if (!ready) options.onStatus?.({ state: 'starting', message: 'Starting the desktop helper…' });
    try {
      const result = (await host.run(
        pluginId,
        {
          id: step.id,
          key: step.key,
          title: step.title,
          check: step.check ?? { type: 'lib' },
          starter: step.starter,
          solution: step.solution,
          checks: step.checks,
          extra: step.extra,
        },
        code,
      )) as CheckRun;
      if (!ready) {
        ready = true;
        options.onStatus?.({ state: 'ready' });
      }
      return { ...result, ms: result.ms || Date.now() - started };
    } catch (e) {
      const message =
        (e as { message?: string } | null)?.message ?? 'The desktop helper did not answer.';
      options.onStatus?.({ state: 'error', message });
      return stoppedRun(message, Date.now() - started);
    }
  };
  return {
    check: latestOnly(run),
    // Node plugins check on Check, not as you type; starting early saves nothing.
    warm() {},
    dispose() {},
  };
}
