// Tests for the Angular plugin's compiler service and harness, through the real
// Node helper and pack, and with the environment the desktop gives its helper
// (`minimal_env` in crates/offerpath-playgrounds: no TEMP, no home folder):
//
//   node scripts/playgrounds/build-packs.mjs angular --install
//   node --test plugins/angular/deps/harness.test.mjs
//
// They also ask Angular itself about the facts the predict steps teach.
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { splitFiles } from '../harness/files.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const platform = `${process.platform}-${process.arch}`;
  const build = pin.builds[platform];
  const bin =
    build &&
    join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}
const KEEP = ['PATH', 'SYSTEMROOT', 'WINDIR', 'COMSPEC', 'PATHEXT', 'LANG'];
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => KEEP.includes(k.toUpperCase())),
);

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const COUNTER = `import { Component, signal } from '@angular/core';

@Component({
  selector: 'app-counter',
  template: \`
    <button type="button" (click)="more()">+</button>
    <p>{{ n() }}</p>
  \`,
})
export class Counter {
  readonly n = signal(0);

  more() {
    this.n.update((n) => n + 1);
  }
}
`;
const CHECKS = `export default async function check(ctx, t) {
  const { Counter } = await ctx.load('Counter');
  const view = await ctx.render(Counter);
  await view.click('button');
  t.equal(view.text('p'), '1', 'One click, one more');
}`;

describe('files in one buffer', () => {
  it('keeps the buffer’s line numbers in every file', () => {
    const files = splitFiles('// ==== file: a.ts ====\nA\n// ==== file: b.ts ====\nB');
    assert.deepEqual(
      files.map((f) => [f.name, f.text.split('\n').findIndex(Boolean) + 1]),
      [
        ['a.ts', 2],
        ['b.ts', 4],
      ],
    );
  });
});

describe('checks through the Node helper, in the desktop’s environment', () => {
  let helper;
  before(async () => {
    assert.ok(
      existsSync(join(root, 'node_modules', '@angular')),
      'Run: node scripts/playgrounds/build-packs.mjs angular --install',
    );
    helper = await startHelper({ node: pinnedNode(), roots: [root], env });
  });
  after(() => helper?.stop());

  const run = (code, checks = CHECKS, { timeoutMs = 15_000, extra = {} } = {}) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      services: 'harness/services.mjs',
      timeoutMs,
      memoryMb: 384,
      setupTimeoutMs: 120_000,
      step: { id: 's', key: 'l/s', checks, extra },
      code,
    });
  const red = (r) => r.checks.find((c) => !c.ok);
  const facts = (r) => {
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    return JSON.parse(r.checks.find((c) => c.info)?.info ?? 'null');
  };

  it('compiles, renders, and shows the page', async () => {
    const r = await run(COUNTER);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.match(r.output.map((o) => o.text ?? '').join('\n'), /<p>1<\/p>/);
  });

  it('puts a mistake in the template on its own line', async () => {
    const r = await run(COUNTER.replace('{{ n() }}', '{{ m() }}'));
    assert.equal(red(r).label, 'Your code compiles');
    assert.match(red(r).message, /line 7: Property 'm' does not exist on type 'Counter'/);
  });

  it('also an unknown element, a block that isn’t closed, a type error and a syntax error', async () => {
    for (const [from, to, message] of [
      ['<p>{{ n() }}</p>', '<app-nope />', /line 7: 'app-nope' is not a known element.*NG8001/],
      ['<p>{{ n() }}</p>', '@if (n()) { <p></p>', /line 7: Unclosed block "if"/],
      ['signal(0)', 'signal(true)', /line 1[47]: .*'(boolean|number)'/],
      ['more() {', 'more( {', /line 1[34]:/],
    ]) {
      const r = await run(COUNTER.replace(from, to));
      assert.match(red(r).message, message);
    }
  });

  it('keeps the line numbers in the second file of a buffer', async () => {
    const r = await run(
      `// ==== file: a.ts ====\nexport const a = 1;\n// ==== file: b.ts ====\n${COUNTER.replace('{{ n() }}', '{{ m() }}')}`,
    );
    assert.match(red(r).message, /line 10: Property 'm'/);
  });

  it('shows the compiler’s warnings without failing the step', async () => {
    const r = await run(COUNTER.replace('</p>', '</p><i>{{ n }}</i>'));
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.match(r.output.map((o) => o.text ?? '').join('\n'), /line 7: n is a function and should be invoked/);
  });

  it('never updates a page for the learner', async () => {
    const stale = COUNTER.replace('readonly n = signal(0);', 'n = () => this.x; x = 0;').replace(
      'this.n.update((n) => n + 1);',
      'setTimeout(() => (this.x = 1));',
    );
    const r = await run(stale);
    assert.equal(red(r).got, '"0"');
  });

  it('reports an error in a handler, with its line', async () => {
    const r = await run(
      COUNTER.replace('n + 1);', "n + 1);\n    throw new Error('boom');"),
    );
    assert.equal(red(r).label, 'Nothing crashed');
    assert.match(red(r).message, /boom \(your code, line 15\)/);
  });

  it('says which export is missing', async () => {
    const r = await run(COUNTER.replace('class Counter', 'class Other'));
    assert.match(red(r).message, /need Counter/);
  });

  it('stops an endless loop, and works again', async () => {
    const r = await run(COUNTER.replace('this.n.update', 'while (true) {}\n    this.n.update'), CHECKS, {
      timeoutMs: 3000,
    });
    assert.equal(r.stopped, true);
    assert.equal((await run(COUNTER)).passed, true);
  });

  it('checks two programs that have nothing in common after each other', async () => {
    for (const name of ['one', 'two', 'one']) {
      const r = await run(
        `export const name = '${name}'; export const len: number = name.length;`,
        `export default async (ctx, t) => t.equal((await ctx.load('name')).name, '${name}', 'name')`,
      );
      assert.equal(r.passed, true, JSON.stringify(r.checks));
    }
  });

  it('reads nothing outside the pack', async () => {
    const r = await run(`import { REPO } from '../../../scripts/playgrounds/shared.mjs';\n${COUNTER}`);
    assert.match(red(r).message, /line 1: Cannot find module/);
  });

  it('runs the learner’s tests, and plants mistakes in a given file', async () => {
    const spec = `// ==== file: sum.ts ====
export const sum = (a: number, b: number) => a + b;
// ==== file: sum.spec.ts ====
import { describe, expect, it, vi } from 'vitest';
import { sum } from './sum';
describe('sum', () => {
  it('adds', () => expect(sum(1, 2)).toBe(3));
  it('waits', async () => {
    vi.useFakeTimers();
    const done = vi.fn();
    setTimeout(done, 5000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(done).toHaveBeenCalledOnce();
  });
});`;
    const checks = `export default async function check(ctx, t) {
      const plant = { file: 'sum.ts', find: 'a + b', replace: 'a - b' };
      const { results, mutants } = await ctx.tests([plant]);
      t.info('facts', JSON.stringify([results, mutants[0]].map((rs) => rs.map((r) => !r.error))));
    }`;
    assert.deepEqual(facts(await run(spec, checks)), [[true, true], [false, true]]);
    const changed = await run(spec.replace('a + b', 'b + a'), checks);
    assert.equal(red(changed).label, 'sum.ts is as it was given');
  });

  // What the predict steps teach.
  const LESSONS = join(root, 'lessons');
  const taskCode = (file, step) => {
    const text = readFileSync(join(LESSONS, file, 'lesson.md'), 'utf8').replace(/\r\n/g, '\n');
    const part = text.slice(text.indexOf(`## step ${step}\n`));
    return /### task\n[\s\S]*?```ts\n([\s\S]*?)```/.exec(part)[1];
  };

  it('fact: who is checked after a click', async () => {
    const code = `import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';\n${taskCode('05-change-detection', 'who-is-checked')}`;
    const r = await run(
      code,
      `export default async function check(ctx, t) {
        const { App } = await ctx.load('App');
        const view = await ctx.render(App);
        view.resetChecks();
        await view.click('button');
        t.info('facts', JSON.stringify(view.checks()));
      }`,
    );
    assert.deepEqual(facts(r), { App: 1, Row: 1, News: 1 });
  });

  it('fact: a mutated array in a signal', async () => {
    const r = await run(
      `import { Component, computed, signal } from '@angular/core';\n${taskCode('04-signals', 'mutation')}`,
      `export default async function check(ctx, t) {
        const { Skills } = await ctx.load('Skills');
        const view = await ctx.render(Skills);
        await view.click('button');
        t.info('facts', JSON.stringify(view.text('p')));
      }`,
    );
    assert.equal(facts(r), '2 / 1');
  });

  it('fact: which requests are sent', async () => {
    const code = `import { Service, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
interface Job { title: string }
${taskCode('07-rxjs', 'cold').replace('export class JobsPage {', '@Service() export class JobsPage { jobs = signal<Job[]>([]); titles = signal<string[]>([]);')}`;
    const r = await run(
      code,
      `export default async function check(ctx, t) {
        const { JobsPage } = await ctx.load('JobsPage');
        const http = ctx.http();
        ctx.inject(JobsPage).load();
        t.info('facts', JSON.stringify(http.all().map((r) => r.request.method)));
      }`,
    );
    assert.deepEqual(facts(r), ['GET', 'GET']);
  });

  it('fact: a component its module doesn’t export', async () => {
    const code = `import { Component, NgModule } from '@angular/core';\n${taskCode('13-older-code', 'ngmodule')}`;
    const none = 'export default async (ctx, t) => t.pass("ok")';
    const compiles = async (...change) => (await run(code.replace(...change), none)).checks[0];
    assert.match((await compiles('', '')).message, /'app-avatar' is not a known element.*NG8001/);
    assert.equal(
      (await compiles('declarations: [Avatar] }', 'declarations: [Avatar], exports: [Avatar] }')).ok,
      true,
    );
    assert.match((await compiles('declarations: [Profile]', 'declarations: [Profile, Avatar]')).message, /NG6007/);
  });

  it('fact: a method in a template runs for every row', async () => {
    const code = `import { Component, signal } from '@angular/core';
interface Candidate { id: number; name: string }
export const stats = { calls: 0 };
const loadCandidates = (): Candidate[] => Array.from({ length: 5000 }, (_, id) => ({ id, name: 'c' + id }));
${taskCode('13-older-code', 'slow-list').replace(/\{ … \}.*/, '{ stats.calls++; return c.id; }')}`;
    const r = await run(
      code,
      `export default async function check(ctx, t) {
        const { Candidates, stats } = await ctx.load('Candidates', 'stats');
        const view = await ctx.render(Candidates);
        stats.calls = 0;
        await ctx.sleep(0);
        view.component.note.set('x');
        await ctx.settle();
        t.info('facts', JSON.stringify(stats.calls));
      }`,
    );
    assert.equal(facts(r), 5000);
  });

  it('starts a new compiler when the old one was ended, and leaves none behind', async () => {
    const mine = await startHelper({ node: pinnedNode(), roots: [], env });
    const job = {
      root,
      content: root,
      harness: 'harness/index.mjs',
      services: 'harness/services.mjs',
      timeoutMs: 15_000,
      memoryMb: 384,
      setupTimeoutMs: 120_000,
      step: { id: 's', key: 'l/s', checks: CHECKS, extra: {} },
      code: COUNTER,
    };
    const pidOf = async () =>
      JSON.parse(
        (
          await mine.run({
            ...job,
            step: {
              ...job.step,
              checks: 'export default async (ctx, t) => t.info("pid", String(ctx.compiler))',
            },
          })
        ).checks[0].info,
      );
    const first = await pidOf();
    assert.ok(alive(first));
    process.kill(first, 'SIGKILL');
    let again = null;
    for (let i = 0; i < 60 && !again?.passed; i++) {
      await sleep(500);
      again = await mine.run(job);
    }
    assert.equal(again.passed, true, JSON.stringify(again.checks));
    const second = await pidOf();
    assert.notEqual(second, first);
    await mine.stop();
    for (let i = 0; i < 20 && alive(second); i++) await sleep(100);
    assert.equal(alive(second), false);

    // A helper that is killed takes its compiler with it.
    const other = await startHelper({ node: pinnedNode(), roots: [], env });
    const r = await other.run({
      ...job,
      step: { ...job.step, checks: 'export default async (ctx, t) => t.info("pid", String(ctx.compiler))' },
    });
    const third = Number(r.checks[0].info);
    other.child.kill('SIGKILL');
    for (let i = 0; i < 50 && alive(third); i++) await sleep(100);
    assert.equal(alive(third), false);
  });
});
