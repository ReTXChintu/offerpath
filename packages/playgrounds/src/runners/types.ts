import type { PageHost } from '../dom/ops';
import type { CheckRun, Step } from '../format';
import type { NodeHost } from '../registry';

import type { TailwindService } from './tailwind';

/** What the Learn page shows while a runner gets ready. */
export type RunnerStatus =
  | { state: 'idle' }
  | { state: 'starting'; message: string }
  | { state: 'ready' }
  | { state: 'error'; message: string };

export interface PluginRunner {
  /**
   * Checks the learner's code. Resolves to null when a newer check replaced
   * this one before it started (typing on never waits for old versions).
   */
  check(step: Step, code: string): Promise<CheckRun | null>;
  /** Starts the runner early, e.g. when a lesson opens. */
  warm(): void;
  dispose(): void;
}

export interface RunnerOptions {
  onStatus?: (status: RunnerStatus) => void;
  /** Tests pass fake workers. */
  createWorker?: () => Worker;
  /** The desktop's Node helper, for `node` plugins (none on the web). */
  nodeHost?: NodeHost | null;
  /** Where a `dom` plugin's pages are rendered; the app's own page by default (tests pass fakes). */
  pageHost?: PageHost;
  /** What compiles a Tailwind plugin's CSS; the app's own worker by default (tests pass fakes). */
  tailwind?: TailwindService;
}

/** A run that was stopped (too slow, or the runner died) as a check result. */
export function stoppedRun(message: string, ms = 0): CheckRun {
  return {
    passed: false,
    stopped: true,
    checks: [{ id: 'run', label: 'Your code finishes in time', ok: false, message }],
    output: [{ type: 'text', tone: 'error', text: message }],
    ms,
  };
}

/**
 * Keeps only the newest pending request: while one runs, a newer call waits,
 * and any call it replaces resolves to null.
 */
export function latestOnly<A extends unknown[], R>(
  run: (...args: A) => Promise<R>,
): (...args: A) => Promise<R | null> {
  let busy = false;
  let waiting: { args: A; resolve: (r: R | null) => void; reject: (e: unknown) => void } | null =
    null;
  const pump = async (args: A): Promise<R> => {
    busy = true;
    try {
      return await run(...args);
    } finally {
      busy = false;
      const next = waiting;
      waiting = null;
      if (next) pump(next.args).then(next.resolve, next.reject);
    }
  };
  return (...args: A) => {
    if (!busy) return pump(args);
    waiting?.resolve(null);
    return new Promise<R | null>((resolve, reject) => {
      waiting = { args, resolve, reject };
    });
  };
}
