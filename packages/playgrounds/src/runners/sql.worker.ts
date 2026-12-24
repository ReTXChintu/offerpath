/// <reference lib="webworker" />
import { PGlite } from '@electric-sql/pglite';
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';

import { SqlEngine, type SqlStep } from '../sql/engine';

/**
 * One PostgreSQL database (PGlite) for the wasm-sql runner. The page kills
 * this worker when a query runs too long: that is the statement timeout.
 */
let engine: SqlEngine | null = null;
let quickjs: Promise<QuickJSWASMModule> | null = null;
const loadQuickJS = () => (quickjs ??= newQuickJSWASMModuleFromVariant(variant));

type Message =
  | { id: number; op: 'init'; seed: string; checkLib: string; dump: ArrayBuffer | null }
  | { id: number; op: 'check'; step: SqlStep; code: string; readOnly: boolean };

const post = (message: unknown, transfer: Transferable[] = []) =>
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(message, transfer);

self.onmessage = async (event: MessageEvent<Message>) => {
  const msg = event.data;
  try {
    if (msg.op === 'init') {
      let db: PGlite;
      if (msg.dump) {
        db = new PGlite({ loadDataDir: new Blob([msg.dump]) });
        await db.waitReady;
      } else {
        post({ type: 'seeding' });
        db = new PGlite();
        await db.waitReady;
        await db.exec(msg.seed);
        await db.exec('VACUUM ANALYZE');
        const blob = (await db.dumpDataDir('gzip')) as Blob;
        const dump = await blob.arrayBuffer();
        post({ type: 'seeded', dump: dump.slice(0) }, []);
      }
      engine = new SqlEngine(db, loadQuickJS, msg.checkLib);
      post({ id: msg.id, ok: true, result: null });
      return;
    }
    if (!engine) throw new Error('The database is not ready yet.');
    const result = await engine.check(msg.step, msg.code, msg.readOnly);
    post({ id: msg.id, ok: true, result });
  } catch (e) {
    post({ id: msg.id, ok: false, error: e instanceof Error ? e.message : String(e) });
  }
};
