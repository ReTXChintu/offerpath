import type { CheckRun, Plugin, Step } from '../format';
import { contentHash } from '../loader';
import { needsFreshDatabase, toSqlStep } from '../sql/engine';

import { readDump, writeDump } from './dump-cache';
import {
  latestOnly,
  stoppedRun,
  type PluginRunner,
  type RunnerOptions,
  type RunnerStatus,
} from './types';
import { TimeoutError, WorkerRpc } from './worker-rpc';

/** A check may take this long (after the database is ready) before its worker is killed. */
export const SQL_CHECK_TIMEOUT_MS = 20_000;
const SEED_TIMEOUT_MS = 120_000;

export const SQL_TOO_SLOW =
  'Stopped after 20 s. A query this slow usually means a missing join condition (a cross join) or a missing index. The database was reset to the clean sample data.';

const defaultWorker = () =>
  new Worker(new URL('./sql.worker.js', import.meta.url), {
    type: 'module',
    name: 'playground-sql',
  });

/**
 * wasm-sql: real PostgreSQL (PGlite) in workers. One warm database answers
 * read-only checks inside "BEGIN READ ONLY … ROLLBACK"; a spare, fresh one
 * takes each check that changes data and is replaced after it.
 */
export function createSqlRunner(plugin: Plugin, options: RunnerOptions = {}): PluginRunner {
  const seed = plugin.files[plugin.manifest.runtime.seed ?? ''] ?? '';
  const checkLib = plugin.files[plugin.manifest.runtime.checkLib ?? ''] ?? '';
  const cacheKey = `${plugin.manifest.id}@${contentHash(seed)}`;
  const create = options.createWorker ?? defaultWorker;
  const status = (s: RunnerStatus) => options.onStatus?.(s);

  // The seeded database, shared by every worker once one has built it.
  let cached: Promise<ArrayBuffer | null> | null = null;
  let seeder: {
    promise: Promise<ArrayBuffer | null>;
    resolve: (d: ArrayBuffer | null) => void;
  } | null = null;

  const init = async (rpc: WorkerRpc) => {
    cached ??= readDump(cacheKey);
    let bytes = await cached;
    // Another worker is building it: wait for that one.
    if (!bytes && seeder) bytes = await seeder.promise;
    const seeding = !bytes;
    if (seeding) {
      let resolve!: (d: ArrayBuffer | null) => void;
      const promise = new Promise<ArrayBuffer | null>((r) => (resolve = r));
      seeder = { promise, resolve };
      status({
        state: 'starting',
        message: 'Building the sample database. This takes about 15 seconds, once.',
      });
    }
    try {
      await rpc.sendRaw(
        { op: 'init', seed, checkLib, dump: bytes ? bytes.slice(0) : null },
        SEED_TIMEOUT_MS,
      );
    } catch (e) {
      if (seeding) {
        seeder?.resolve(null);
        seeder = null;
      }
      throw e;
    }
    status({ state: 'ready' });
  };
  const onEvent = (event: unknown) => {
    const e = event as { type?: string; dump?: ArrayBuffer };
    if (e.type === 'seeded' && e.dump) {
      cached = Promise.resolve(e.dump);
      seeder?.resolve(e.dump);
      seeder = null;
      void writeDump(cacheKey, e.dump);
    }
  };

  const checker = new WorkerRpc({ create, init, onEvent });
  let spare = new WorkerRpc({ create, init, onEvent });

  const run = async (step: Step, code: string): Promise<CheckRun> => {
    const sqlStep = toSqlStep(step);
    const fresh = needsFreshDatabase(sqlStep, code);
    const started = Date.now();
    if (!checker.alive) status({ state: 'starting', message: 'Starting PostgreSQL…' });
    let rpc: WorkerRpc;
    if (fresh) {
      rpc = spare;
      spare = new WorkerRpc({ create, init, onEvent });
    } else rpc = checker;
    try {
      // The database must be ready before the clock starts.
      await rpc.ensure();
      return await rpc.call<CheckRun>(
        { op: 'check', step: sqlStep, code, readOnly: !fresh },
        SQL_CHECK_TIMEOUT_MS,
      );
    } catch (e) {
      if (e instanceof TimeoutError) return stoppedRun(SQL_TOO_SLOW, Date.now() - started);
      return stoppedRun(`The SQL runner stopped: ${(e as Error).message}`, Date.now() - started);
    } finally {
      if (fresh) {
        rpc.kill();
        // Warm the next spare in the background.
        void spare.ensure().catch(() => undefined);
      }
    }
  };

  return {
    check: latestOnly(run),
    warm() {
      void checker.ensure().catch((e: Error) => status({ state: 'error', message: e.message }));
    },
    dispose() {
      checker.kill();
      spare.kill();
    },
  };
}
