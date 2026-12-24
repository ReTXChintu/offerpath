/**
 * The engines in-process, for Node: `pnpm plugins:verify` and tests. No
 * workers; the caller owns the databases.
 */
import { PGlite } from '@electric-sql/pglite';
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';

import type { CheckRun, Plugin, Step } from './format';
import { JsEngine } from './js/engine';
import { needsFreshDatabase, SqlEngine, toSqlStep } from './sql/engine';
import { typeScriptFrom } from './ts/compiler';

export { JsEngine } from './js/engine';
export { SqlEngine, needsFreshDatabase } from './sql/engine';
export { runInQuickJS } from './quickjs/host';
export { createTsCompiler, PLAYGROUND_GLOBALS_DTS } from './ts/compiler';
export type { TsCompileResult, TsCompiler, TsDiagnostic } from './ts/compiler';

let quickjs: Promise<QuickJSWASMModule> | null = null;
export const loadQuickJS = () => (quickjs ??= newQuickJSWASMModuleFromVariant(variant));
export const loadTypeScript = async () => typeScriptFrom(await import('typescript'));

export interface NodeChecker {
  check(step: Step, code: string): Promise<CheckRun>;
  close(): Promise<void>;
}

/** Checks steps of one plugin in this process, the way the app's runner does. */
export async function createNodeChecker(plugin: Plugin): Promise<NodeChecker> {
  const { runtime } = plugin.manifest;
  if (runtime.kind === 'wasm-js') {
    const engine = new JsEngine(
      loadQuickJS,
      {
        lib: plugin.files[runtime.lib ?? ''],
        checkLib: plugin.files[runtime.checkLib ?? ''],
        typesLib: runtime.typecheck ? plugin.files[runtime.typecheck] : undefined,
      },
      runtime.timeoutMs,
      loadTypeScript,
    );
    return {
      check: (step, code) =>
        engine.check(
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
        ),
      close: async () => undefined,
    };
  }
  if (runtime.kind === 'wasm-sql') {
    const seed = plugin.files[runtime.seed ?? ''] ?? '';
    const checkLib = plugin.files[runtime.checkLib ?? ''] ?? '';
    const source = new PGlite();
    await source.waitReady;
    await source.exec(seed);
    await source.exec('VACUUM ANALYZE');
    const dump = (await source.dumpDataDir('gzip')) as Blob;
    await source.close();
    const open = async () => {
      const db = new PGlite({ loadDataDir: dump });
      await db.waitReady;
      return db;
    };
    const shared = await open();
    const sharedEngine = new SqlEngine(shared, loadQuickJS, checkLib);
    return {
      async check(step, code) {
        const sqlStep = toSqlStep(step);
        if (!needsFreshDatabase(sqlStep, code)) return sharedEngine.check(sqlStep, code, true);
        const db = await open();
        try {
          return await new SqlEngine(db, loadQuickJS, checkLib).check(sqlStep, code, false);
        } finally {
          await db.close();
        }
      },
      close: () => shared.close(),
    };
  }
  throw new Error(`Node can't check ${runtime.kind} plugins yet.`);
}
