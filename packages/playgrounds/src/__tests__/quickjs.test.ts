import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import { beforeAll, describe, expect, it } from 'vitest';

import { JsEngine } from '../js/engine';
import { moduleToScript } from '../quickjs/check-script';
import { runInQuickJS, TIMED_OUT_MESSAGE } from '../quickjs/host';

let quickjs: QuickJSWASMModule;
beforeAll(async () => {
  quickjs = await newQuickJSWASMModuleFromVariant(variant);
});

describe('runInQuickJS', () => {
  it('awaits async host functions', async () => {
    const r = await runInQuickJS(quickjs, {
      sources: [],
      call: '(async () => { const rows = await q("x"); return rows.length + n; })()',
      globals: { n: 10 },
      functions: { q: async () => [1, 2, 3] },
    });
    expect(r).toMatchObject({ value: 13, timedOut: false });
  });

  it('passes host errors in as rejections', async () => {
    const r = await runInQuickJS(quickjs, {
      sources: [],
      call: '(async () => { try { await q(); } catch (e) { return "caught " + e.message; } })()',
      functions: {
        q: async () => {
          throw new Error('syntax error at "FORM"');
        },
      },
    });
    expect(r.value).toBe('caught syntax error at "FORM"');
  });

  it('runs virtual timers in order', async () => {
    const r = await runInQuickJS(quickjs, {
      sources: [],
      call: `new Promise((done) => {
        const seen = [];
        setTimeout(() => seen.push('b'), 20);
        setTimeout(() => seen.push('a'), 10);
        setTimeout(() => done(seen), 30);
      })`,
    });
    expect(r.value).toEqual(['a', 'b']);
  });

  it('stops an endless loop', async () => {
    const started = Date.now();
    const r = await runInQuickJS(quickjs, { sources: [], call: 'while (true) {}', timeoutMs: 300 });
    expect(r).toMatchObject({ timedOut: true, error: TIMED_OUT_MESSAGE });
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it('says when a promise never resolves', async () => {
    const r = await runInQuickJS(quickjs, { sources: [], call: 'new Promise(() => {})' });
    expect(r.error).toMatch(/never resolves/);
  });

  it('collects console output', async () => {
    const r = await runInQuickJS(quickjs, {
      sources: [{ name: 'a.js', code: 'console.log("hi", { a: 1 })' }],
      call: '1',
    });
    expect(r.logs).toEqual(['hi {"a":1}']);
  });
});

describe('moduleToScript', () => {
  it('rewrites the export forms checks use', () => {
    const s = moduleToScript(
      'export async function before(c) {}\nexport default async function check(c, t) {}\nexport const x = 1;',
    );
    expect(s).toContain('__exports.before = async function before');
    expect(s).toContain('__exports.default = async function check');
    expect(s).toContain('__exports.x = 1');
  });

  it('refuses imports', () => {
    expect(() => moduleToScript("import x from 'y';")).toThrow(/cannot import/);
  });
});

describe('JsEngine', () => {
  const step = {
    id: 'add',
    key: 'basics/add',
    title: 'Add',
    starter: '',
    solution: '',
    extra: {},
  };

  it('runs a lib check', async () => {
    const lib = `globalThis.playground = { async check(step, code) {
      const ok = code.includes('+');
      return { checks: [{ id: 'plus', label: 'Uses +', ok, ...(ok ? {} : { message: 'Use +' }) }], output: [{ type: 'text', tone: 'info', text: step.key }] };
    } };`;
    const engine = new JsEngine(async () => quickjs, { lib });
    const good = await engine.check({ ...step, check: { type: 'lib' } }, 'a + b');
    expect(good).toMatchObject({ passed: true, output: [{ type: 'text', text: 'basics/add' }] });
    const bad = await engine.check({ ...step, check: { type: 'lib' } }, 'a - b');
    expect(bad.passed).toBe(false);
    expect(bad.checks[0]).toMatchObject({ label: 'Uses +', ok: false, message: 'Use +' });
  });

  it('runs a script check with t', async () => {
    const checks = `export default async function check(ctx, t) {
      const add = (0, eval)('(' + ctx.code + ')');
      t.equal(add(2, 3), 5, 'add(2, 3) is 5');
    }`;
    const engine = new JsEngine(async () => quickjs, {});
    const run = await engine.check(
      { ...step, check: { type: 'script' }, checks },
      '(a, b) => a - b',
    );
    expect(run.checks[0]).toMatchObject({ ok: false, expected: '5', got: '-1' });
  });

  it('reports a learner loop as a stopped run', async () => {
    const lib =
      'globalThis.playground = { check: (s, code) => { (0, eval)(code); return { checks: [] }; } };';
    const engine = new JsEngine(async () => quickjs, { lib }, 300);
    const run = await engine.check({ ...step, check: { type: 'lib' } }, 'for(;;){}');
    expect(run).toMatchObject({ passed: false, stopped: true });
  });
});
