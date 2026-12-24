/**
 * The runners for the app (desktop webview and web): each runs in workers,
 * which the app's bundler builds from `sql.worker.js` / `js.worker.js`.
 */
import type { Plugin } from './format';
import { createJsRunner } from './runners/js';
import { createNodeRunner } from './runners/node';
import { createSqlRunner } from './runners/sql';
import type { PluginRunner, RunnerOptions } from './runners/types';

export { createJsRunner, JS_TOO_SLOW } from './runners/js';
export { createNodeRunner } from './runners/node';
export { createSqlRunner, SQL_CHECK_TIMEOUT_MS, SQL_TOO_SLOW } from './runners/sql';
export { latestOnly, stoppedRun } from './runners/types';
export type { PluginRunner, RunnerOptions, RunnerStatus } from './runners/types';
export { TimeoutError, WorkerRpc, WorkerStoppedError } from './runners/worker-rpc';

/** The runner for a plugin's runtime, or null when its steps need none (or one this app lacks). */
export function createRunner(plugin: Plugin, options: RunnerOptions = {}): PluginRunner | null {
  switch (plugin.manifest.runtime.kind) {
    case 'wasm-sql':
      return createSqlRunner(plugin, options);
    case 'wasm-js':
      return createJsRunner(plugin, options);
    case 'node':
      // Only the desktop has the Node helper; the web shows these lessons to read.
      return options.nodeHost ? createNodeRunner(plugin, options.nodeHost, options) : null;
    default:
      return null;
  }
}
