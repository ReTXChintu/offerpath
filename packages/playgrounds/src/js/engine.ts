import type { QuickJSWASMModule } from 'quickjs-emscripten-core';

import {
  allPassed,
  type CheckResult,
  type CheckRun,
  type CheckSpec,
  type RunOutput,
} from '../format';
import { pageSource } from '../dom/files';
import { PAGE_OPS, type PageHost } from '../dom/ops';
import { asCheckResults, moduleToScript, TESTER_PRELUDE } from '../quickjs/check-script';
import { runInQuickJS } from '../quickjs/host';
import { parseStepTests, runStepTests } from './tests';
import {
  createTsCompiler,
  formatDiagnostics,
  type TsCompiler,
  type TypeScriptModule,
} from '../ts/compiler';

/** What the wasm-js engine needs to know about a step. */
export interface JsStep {
  id: string;
  key: string;
  title: string;
  check: CheckSpec;
  /** The editor's language; a page step's buffer is its `index.html` or `styles.css` by it. */
  lang?: string;
  starter?: string;
  solution?: string;
  checks?: string;
  extra: Record<string, string>;
}

export interface JsPluginCode {
  /** The plugin's library (`runtime.lib`), evaluated first. */
  lib?: string;
  /** Shared helpers for script checks (`runtime.checkLib`). */
  checkLib?: string;
  /** `runtime.typecheck`: the ES library's declarations; the learner writes TypeScript. */
  typesLib?: string;
}

export const JS_CHECK_TIMEOUT_MS = 8_000;

/**
 * `wasm-js`: everything runs in QuickJS (WebAssembly), the learner's code,
 * the plugin's library and its checks, with a fresh runtime per run.
 *
 * A `lib` check calls the library's `playground.check(step, code)`, which
 * returns `{ checks, output }`. A `script` check runs the step's checks.js
 * with `ctx.code` and, when the plugin has a library, `ctx.lib` = its
 * `playground` object.
 *
 * With a `page` (the `dom` runner) the learner's code is a web page, not a
 * script: it is rendered by a real browser engine outside QuickJS, and the
 * check script asks about it through async host functions (`ctx.style`,
 * `ctx.box`, `ctx.name`…, see `dom/ops.ts`).
 */
export class JsEngine {
  private compiler: Promise<TsCompiler> | null = null;

  constructor(
    private readonly quickjs: () => Promise<QuickJSWASMModule>,
    private readonly code: JsPluginCode,
    private readonly timeoutMs = JS_CHECK_TIMEOUT_MS,
    /** Loads the TypeScript compiler (only asked for when `typesLib` is set). */
    private readonly loadTypeScript?: () => Promise<TypeScriptModule>,
    /** The `dom` runner: where the learner's page is rendered and read. */
    private readonly page?: PageHost,
  ) {}

  private typescript(): Promise<TsCompiler> {
    const lib = this.code.typesLib;
    if (lib === undefined) throw new Error('This plugin does not use TypeScript.');
    if (!this.loadTypeScript) throw new Error('This runner has no TypeScript compiler.');
    const load = this.loadTypeScript;
    this.compiler ??= load().then((ts) => createTsCompiler(ts, lib));
    this.compiler.catch(() => {
      this.compiler = null;
    });
    return this.compiler;
  }

  /** Loads the compiler and parses the ES library once (TypeScript plugins). */
  async warmTypeScript(): Promise<void> {
    (await this.typescript()).check('');
  }

  async check(step: JsStep, code: string): Promise<CheckRun> {
    const page = this.page;
    if (!page) return this.run(step, code);
    const source = pageSource(step, code);
    const started = Date.now();
    const opened = await page.open(source);
    if (opened?.error) {
      return {
        passed: false,
        checks: [{ id: 'css', label: 'Your CSS compiles', ok: false, message: opened.error }],
        output: [{ type: 'text', tone: 'error', text: opened.error }],
        ms: Date.now() - started,
      };
    }
    try {
      return await this.run(step, code, {
        functions: {
          __dom: (op: unknown, args: unknown) =>
            page.call(String(op), Array.isArray(args) ? (args as unknown[]) : []),
        },
        globals: {
          __domOps: PAGE_OPS,
          __page: {
            html: source.html,
            css: source.css,
            files: Object.fromEntries(source.files.map((f) => [f.name, f.text])),
            // Only a compiled page (Tailwind) has these.
            ...(opened ? { unknown: opened.unknown, output: opened.css } : {}),
          },
        },
      });
    } finally {
      await page.close().catch(() => undefined);
    }
  }

  private async run(
    step: JsStep,
    code: string,
    host: {
      functions?: Record<string, (...args: unknown[]) => unknown>;
      globals?: Record<string, unknown>;
    } = {},
  ): Promise<CheckRun> {
    const started = Date.now();
    const quickjs = await this.quickjs();
    const stepInfo = {
      id: step.id,
      key: step.key,
      lessonId: step.key.split('/')[0],
      solution: step.solution ?? '',
      starter: step.starter ?? '',
      extra: step.extra,
    };
    let run = code;
    let source: string | undefined;
    let diagnostics: unknown[] | undefined;
    const functions: Record<string, (...args: unknown[]) => unknown> = { ...host.functions };
    const typeOutput: RunOutput[] = [];
    if (this.code.typesLib !== undefined) {
      const compiler = await this.typescript();
      const compiled = compiler.check(code);
      source = code;
      run = compiled.js;
      diagnostics = compiled.diagnostics;
      functions.__typecheck = (text: unknown) => compiler.check(String(text ?? ''));
      if (compiled.diagnostics.length) {
        typeOutput.push({
          type: 'text',
          tone: 'error',
          text: `Type errors:\n${formatDiagnostics(compiled.diagnostics)}`,
        });
      }
    }
    if (step.check.type === 'tests') {
      // Named tests, each on its own clock (the missions plugin): see tests.ts.
      const result = runStepTests(quickjs, parseStepTests(step.checks), run);
      return { ...result, output: [...result.output, ...typeOutput] };
    }
    const sources = [{ name: 'tester.js', code: TESTER_PRELUDE }];
    if (this.code.lib) sources.push({ name: 'plugin-lib.js', code: this.code.lib });

    let call: string;
    if (step.check.type === 'lib') {
      if (!this.code.lib)
        throw new Error(`Step "${step.key}" uses "check: lib", but the plugin has no library.`);
      call = `(async () => {
        if (!globalThis.playground || typeof playground.check !== 'function') {
          throw new Error('The plugin library does not define playground.check(step, code).');
        }
        return await playground.check(__step, __code);
      })()`;
    } else if (step.check.type === 'script' && step.checks) {
      if (this.code.checkLib) sources.push({ name: 'check-lib.js', code: this.code.checkLib });
      sources.push({ name: 'checks.js', code: moduleToScript(step.checks) });
      call = `(async () => {
        const t = __makeTester();
        const ctx = { code: __code, step: __step, lib: globalThis.playground };
        if (globalThis.__source !== undefined) {
          ctx.source = __source;
          ctx.diagnostics = __diagnostics;
          ctx.typecheck = async (text) => __typecheck(text);
        }
        if (globalThis.__domOps) {
          for (const op of __domOps) ctx[op] = (...args) => __dom(op, args);
          ctx.html = __page.html;
          ctx.css = __page.css;
          ctx.files = __page.files;
          if (__page.unknown) {
            ctx.unknown = __page.unknown;
            ctx.output = __page.output;
          }
        }
        await __exports.default(ctx, t);
        return { checks: t.results };
      })()`;
    } else {
      throw new Error(`Step "${step.key}" has no check the wasm-js runner knows.`);
    }

    const r = await runInQuickJS(quickjs, {
      sources,
      call,
      globals: {
        __step: stepInfo,
        __code: run,
        ...host.globals,
        ...(source !== undefined ? { __source: source, __diagnostics: diagnostics } : {}),
      },
      functions,
      timeoutMs: this.timeoutMs,
    });
    const ms = Date.now() - started;
    const logs: RunOutput[] = r.logs.length ? [{ type: 'logs', lines: r.logs }] : [];
    if (r.error) {
      const checks: CheckResult[] = [
        {
          id: 'run',
          label: 'Your code runs',
          ok: false,
          message: r.timedOut ? r.error : `Something went wrong: ${r.error}`,
        },
      ];
      return {
        passed: false,
        checks,
        output: [{ type: 'text', tone: 'error', text: r.error }, ...typeOutput, ...logs],
        stopped: r.timedOut,
        ms,
      };
    }
    const value = (r.value ?? {}) as { checks?: unknown; output?: unknown };
    const checks = asCheckResults(value.checks);
    const output = Array.isArray(value.output) ? (value.output as RunOutput[]) : [];
    return { passed: allPassed(checks), checks, output: [...output, ...typeOutput, ...logs], ms };
  }
}
