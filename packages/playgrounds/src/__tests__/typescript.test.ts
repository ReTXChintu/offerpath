import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule } from 'quickjs-emscripten-core';
import ts from 'typescript';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { JsEngine } from '../js/engine';
import { createTsCompiler, formatDiagnostics, typeScriptFrom } from '../ts/compiler';

/** A small ES library, enough for these tests (the plugins get ES2023 from plugins/build.mjs). */
const require = createRequire(import.meta.url);
const lib =
  '/// <reference no-default-lib="true"/>\n' +
  ['es5', 'es2015.core', 'es2015.collection', 'es2015.iterable', 'es2015.promise', 'es2015.symbol']
    .map((n) => readFileSync(require.resolve(`typescript/lib/lib.${n}.d.ts`), 'utf8'))
    .join('\n')
    .replace(/\/\/\/\s*<reference [^>]*\/>/g, '');

let quickjs: QuickJSWASMModule;
beforeAll(async () => {
  quickjs = await newQuickJSWASMModuleFromVariant(variant);
});

describe('createTsCompiler', () => {
  const compiler = createTsCompiler(ts, lib);

  it('reports type errors with their line and still emits JavaScript', () => {
    const r = compiler.check(
      "const total: number = 1;\nconst label: number = 'x';\nconsole.log(total, label);",
    );
    expect(r.diagnostics).toEqual([
      expect.objectContaining({ line: 2, column: 7, code: 2322, category: 'error' }),
    ]);
    expect(r.diagnostics[0]!.message).toBe("Type 'string' is not assignable to type 'number'.");
    expect(r.js).toContain("const label = 'x';");
    expect(r.js).not.toContain(': number');
    expect(formatDiagnostics(r.diagnostics)).toBe(
      "line 2: Type 'string' is not assignable to type 'number'. (TS2322)",
    );
  });

  it('is strict and knows the playground globals', () => {
    const r = compiler.check(
      'function f(x) { return x; }\nsetTimeout(() => console.log(structuredClone({ a: 1 })), 0);',
    );
    expect(r.diagnostics.map((d) => d.code)).toEqual([7006]); // x implicitly has an 'any' type
  });

  it('turns an unused @ts-expect-error into an error, for type tests', () => {
    const loose = compiler.check(
      'function id(x: any) { return x; }\n// @ts-expect-error\nconst n: number = id("a");',
    );
    expect(loose.diagnostics.map((d) => d.code)).toEqual([2578]);
    const tight = compiler.check(
      'function id<T>(x: T): T { return x; }\n// @ts-expect-error\nconst n: number = id("a");',
    );
    expect(tight.diagnostics).toEqual([]);
  });

  it('reports syntax errors', () => {
    const r = compiler.check('const a = ;');
    expect(r.diagnostics[0]).toMatchObject({ line: 1, code: 1109 });
  });

  it('keeps the parsed library, so later checks are fast', () => {
    compiler.check('const a = 1;');
    const started = Date.now();
    for (let i = 0; i < 5; i++) compiler.check(`const a${i}: string = 'x';`);
    expect((Date.now() - started) / 5).toBeLessThan(400);
  });

  it('reads the module from import() with or without default', () => {
    expect(typeScriptFrom(ts)).toBe(ts);
    expect(typeScriptFrom({ default: ts })).toBe(ts);
  });
});

describe('JsEngine with TypeScript', () => {
  const step = {
    id: 'add',
    key: 'basics/add',
    title: 'Add',
    starter: '',
    solution: '',
    extra: {},
    check: { type: 'script' as const },
  };
  const loadTs = vi.fn(async () => ts);
  const engine = new JsEngine(async () => quickjs, { typesLib: lib }, 2000, loadTs);
  const checks = `export default async function check(ctx, t) {
    t.equal(ctx.diagnostics.length, 0, 'No type errors', ctx.diagnostics.map((d) => d.message).join(' '));
    const exports = {};
    const add = (0, eval)('(function (exports) {' + ctx.code + '\\n;return add; })')(exports);
    t.equal(add(2, 3), 5, 'add(2, 3) is 5');
    const loose = await ctx.typecheck(ctx.source + '\\n// @ts-expect-error\\nadd("2", 3);');
    t.ok(loose.diagnostics.length === 0, 'add refuses strings', 'add("2", 3) should be a type error.');
    t.ok(ctx.source.includes(': number'), 'ctx.source is the TypeScript');
  }`;

  it('checks types and runtime results from one script', async () => {
    const good = await engine.check(
      { ...step, checks },
      'function add(a: number, b: number): number { return a + b; }',
    );
    expect(good.checks.filter((c) => !c.ok)).toEqual([]);
    expect(good.passed).toBe(true);

    const loose = await engine.check(
      { ...step, checks },
      'function add(a: any, b: number): number { return a + b; }',
    );
    expect(loose.passed).toBe(false);
    expect(loose.checks.find((c) => c.label === 'add refuses strings')?.ok).toBe(false);

    const wrongType = await engine.check(
      { ...step, checks },
      'function add(a: number, b: number): string { return a + b; }',
    );
    expect(wrongType.checks[0]).toMatchObject({ label: 'No type errors', ok: false });
    expect(wrongType.output[0]).toMatchObject({ type: 'text', tone: 'error' });
    expect((wrongType.output[0] as { text: string }).text).toContain('line 1:');
    expect(loadTs).toHaveBeenCalledTimes(1);
  });

  it('stops an endless loop in the compiled code', async () => {
    const run = await engine.check(
      {
        ...step,
        checks: `export default async function check(ctx, t) {
          (0, eval)('(function (exports) {' + ctx.code + '\\n})')({});
          t.pass('ran');
        }`,
      },
      'let i: number = 0;\nwhile (true) { i++; }',
    );
    expect(run).toMatchObject({ passed: false, stopped: true });
  });

  it('says so when the runner has no compiler', async () => {
    const bare = new JsEngine(async () => quickjs, { typesLib: lib });
    await expect(bare.check({ ...step, checks }, 'const a = 1;')).rejects.toThrow(
      'no TypeScript compiler',
    );
  });
});
