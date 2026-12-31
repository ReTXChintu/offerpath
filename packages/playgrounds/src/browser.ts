/**
 * The runners for the app (desktop webview and web): each runs in workers,
 * which the app's bundler builds from `sql.worker.js` / `js.worker.js`. The
 * `dom` runner also renders the learner's page in hidden sandboxed frames of
 * the app's own page (`dom/reader.ts`), since a worker has no DOM.
 */
import type { Plugin } from './format';
import { createDomRunner } from './runners/dom';
import { createJsRunner } from './runners/js';
import { createNodeRunner } from './runners/node';
import { createSqlRunner } from './runners/sql';
import type { PluginRunner, RunnerOptions } from './runners/types';

export { guardPreviewDocument, previewIsOurs } from './dom/preview';
export { PageReader } from './dom/reader';
export { emulateScheme } from './dom/states';
export type { Box, ElementInfo, RuleInfo, ViewOptions } from './dom/reader';
export { createDomRunner, PAGE_TOO_SLOW } from './runners/dom';
export { createJsRunner, JS_TOO_SLOW } from './runners/js';
export { createNodeRunner } from './runners/node';
export { createSqlRunner, SQL_CHECK_TIMEOUT_MS, SQL_TOO_SLOW } from './runners/sql';
export { acquireTailwind, createTailwindService, TAILWIND_TOO_SLOW } from './runners/tailwind';
export type { TailwindService } from './runners/tailwind';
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
    case 'dom':
      return createDomRunner(plugin, options);
    case 'node':
      // Only the desktop has the Node helper; the web shows these lessons to read.
      return options.nodeHost ? createNodeRunner(plugin, options.nodeHost, options) : null;
    default:
      return null;
  }
}
