import type { QuickJSWASMModule } from 'quickjs-emscripten-core';

import { allPassed, type CheckResult, type CheckRun, type RunOutput } from '../format';
import { asCheckResults, moduleToScript, TESTER_PRELUDE } from '../quickjs/check-script';
import { runInQuickJS } from '../quickjs/host';

/** What the wasm-js engine needs to know about a step. */
export interface JsStep {
  id: string;
  key: string;
  title: string;
  check: { type: 'result'; ordered: boolean } | { type: 'script' } | { type: 'lib' };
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
 */
export class JsEngine {
  constructor(
    private readonly quickjs: () => Promise<QuickJSWASMModule>,
    private readonly code: JsPluginCode,
    private readonly timeoutMs = JS_CHECK_TIMEOUT_MS,
  ) {}

  async check(step: JsStep, code: string): Promise<CheckRun> {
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
        await __exports.default({ code: __code, step: __step, lib: globalThis.playground }, t);
        return { checks: t.results };
      })()`;
    } else {
      throw new Error(`Step "${step.key}" has no check the wasm-js runner knows.`);
    }

    const r = await runInQuickJS(quickjs, {
      sources,
      call,
      globals: { __step: stepInfo, __code: code },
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
        output: [{ type: 'text', tone: 'error', text: r.error }, ...logs],
        stopped: r.timedOut,
        ms,
      };
    }
    const value = (r.value ?? {}) as { checks?: unknown; output?: unknown };
    const checks = asCheckResults(value.checks);
    const output = Array.isArray(value.output) ? (value.output as RunOutput[]) : [];
    return { passed: allPassed(checks), checks, output: [...output, ...logs], ms };
  }
}
