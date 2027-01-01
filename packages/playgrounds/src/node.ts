/**
 * The engines in-process, for Node: `pnpm plugins:verify` and tests. No
 * workers; the caller owns the databases.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';

import type { PageSource } from './dom/files';
import type { PageHost } from './dom/ops';
import type { CheckRun, Plugin, Step } from './format';
import { JsEngine, type JsStep } from './js/engine';
import { needsFreshDatabase, SqlEngine, toSqlStep } from './sql/engine';
import { withTailwind } from './tailwind/page';
import { typeScriptFrom } from './ts/compiler';

export { JsEngine } from './js/engine';
export { SqlEngine, needsFreshDatabase } from './sql/engine';
export { runInQuickJS } from './quickjs/host';
export { createTsCompiler, PLAYGROUND_GLOBALS_DTS } from './ts/compiler';
export type { TsCompileResult, TsCompiler, TsDiagnostic } from './ts/compiler';

let quickjs: Promise<QuickJSWASMModule> | null = null;
export const loadQuickJS = () => (quickjs ??= newQuickJSWASMModuleFromVariant(variant));
export const loadTypeScript = async () => typeScriptFrom(await import('typescript'));

const toJsStep = (step: Step): JsStep => ({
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

export interface NodeChecker {
  check(step: Step, code: string): Promise<CheckRun>;
  close(): Promise<void>;
}

/** The part of a Playwright page the page host uses (so this package needs no Playwright). */
export interface BrowserPageLike {
  route(
    url: string | RegExp,
    handler: (route: {
      request(): { url(): string };
      fulfill(response: {
        status?: number;
        contentType?: string;
        headers?: Record<string, string>;
        body?: string;
      }): Promise<void>;
      abort(): Promise<void>;
    }) => unknown,
  ): Promise<unknown>;
  goto(url: string): Promise<unknown>;
  evaluate<R, A>(fn: (arg: A) => R | Promise<R>, arg: A): Promise<R>;
}

/** The address of the blank page that stands in for the app in a driven browser. */
export const PAGE_HOST_URL = 'http://offerpath-pages.test/';

export interface BrowserPageHost extends PageHost {
  /** Addresses a learner page tried to load. The policy and the sandbox keep this empty. */
  readonly requests: string[];
}

/**
 * A `dom` plugin's page host in a browser driven from Node (Playwright's
 * Chromium): `plugins:verify` and the tests. The page it opens stands in for
 * the app: a blank document, served with the desktop's own Content Security
 * Policy when `csp` is given, that loads the page reader as its only script.
 * Learner pages are then rendered and read by the same code as in the app.
 */
export async function createBrowserPageHost(
  page: BrowserPageLike,
  options: { csp?: string; readerScript?: string } = {},
): Promise<BrowserPageHost> {
  const reader =
    options.readerScript ??
    readFileSync(fileURLToPath(new URL('./dom-reader.global.js', import.meta.url)), 'utf8');
  const requests: string[] = [];
  await page.route(/.*/, (route) => {
    const url = route.request().url();
    if (url === PAGE_HOST_URL) {
      return route.fulfill({
        status: 200,
        contentType: 'text/html',
        headers: options.csp ? { 'content-security-policy': options.csp } : {},
        body: '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Offerpath pages</title></head><body><script src="/reader.js"></script></body></html>',
      });
    }
    if (url === `${PAGE_HOST_URL}reader.js`) {
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: reader });
    }
    requests.push(url);
    return route.abort();
  });
  await page.goto(PAGE_HOST_URL);
  type Reader = { __offerpathPage?: PageHost };
  const ready = await page.evaluate(
    () => typeof (globalThis as unknown as Reader).__offerpathPage?.call === 'function',
    null,
  );
  if (!ready) throw new Error('The page reader did not load in the browser.');
  return {
    requests,
    open: (source: PageSource) =>
      page.evaluate((s) => (globalThis as unknown as Reader).__offerpathPage!.open(s), source),
    call: (op, args) =>
      page.evaluate(([o, a]) => (globalThis as unknown as Reader).__offerpathPage!.call(o, a), [
        op,
        args,
      ] as [string, unknown[]]),
    close: () =>
      page.evaluate(() => (globalThis as unknown as Reader).__offerpathPage!.close(), null),
  };
}

/** Checks steps of one plugin in this process, the way the app's runner does. */
export async function createNodeChecker(
  plugin: Plugin,
  options: {
    /** `dom` plugins: a browser's page host (`createBrowserPageHost`). */
    page?: PageHost;
  } = {},
): Promise<NodeChecker> {
  const { runtime } = plugin.manifest;
  if (runtime.kind === 'dom') {
    if (!options.page) throw new Error('A dom plugin is checked in a browser: pass its page host.');
    const engine = new JsEngine(
      loadQuickJS,
      { checkLib: plugin.files[runtime.checkLib ?? ''] },
      runtime.timeoutMs ?? 12_000,
      undefined,
      runtime.styles === 'tailwind'
        ? withTailwind(options.page, (await import('./tailwind/load')).compileTailwind)
        : options.page,
    );
    return {
      check: (step, code) => engine.check(toJsStep(step), code),
      close: async () => undefined,
    };
  }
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
      check: (step, code) => engine.check(toJsStep(step), code),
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
