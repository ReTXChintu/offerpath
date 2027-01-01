// Tests for the Vue plugin's compiler service and harness, through the real
// Node helper and pack, and with the environment the desktop gives its helper
// (`minimal_env` in crates/offerpath-playgrounds: no TEMP, no home folder):
//
//   node scripts/playgrounds/build-packs.mjs vue --install
//   node --test plugins/vue/deps/harness.test.mjs
//
// They also ask Vue itself about the facts the predict steps teach.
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

const COUNTER = `<script setup lang="ts">
import { ref } from 'vue';

const n = ref(0);

function more() {
  n.value++;
}
</script>

<template>
  <button type="button" @click="more">+</button>
  <p>{{ n }}</p>
</template>
`;
const CHECKS = `export default async function check(ctx, t) {
  const { App } = await ctx.load('App');
  const view = await ctx.render(App);
  await view.click('button');
  t.equal(view.text('p'), '1', 'One click, one more');
}`;

describe('files in one buffer', () => {
  it('keeps the buffer’s line numbers in every file', () => {
    const files = splitFiles('// ==== file: a.ts ====\nA\n// ==== file: B.vue ====\nB');
    assert.deepEqual(
      files.map((f) => [f.name, f.text.split('\n').findIndex(Boolean) + 1]),
      [
        ['a.ts', 2],
        ['B.vue', 4],
      ],
    );
  });
  it('names a buffer without markers by what is in it', () => {
    assert.equal(splitFiles(COUNTER)[0].name, 'App.vue');
    assert.equal(splitFiles('export const a = 1;')[0].name, 'main.ts');
  });
});

describe('checks through the Node helper, in the desktop’s environment', () => {
  let helper;
  before(async () => {
    assert.ok(
      existsSync(join(root, 'node_modules', 'vue')),
      'Run: node scripts/playgrounds/build-packs.mjs vue --install',
    );
    helper = await startHelper({ node: pinnedNode(), roots: [root], env });
  });
  after(() => helper?.stop());

  const jobOf = (code, checks, timeoutMs = 20_000) => ({
    root,
    content: root,
    harness: 'harness/index.mjs',
    services: 'harness/services.mjs',
    timeoutMs,
    memoryMb: 384,
    setupTimeoutMs: 120_000,
    step: { id: 's', key: 'l/s', checks, extra: {} },
    code,
  });
  const run = (code, checks = CHECKS, timeoutMs) => helper.run(jobOf(code, checks, timeoutMs));
  const red = (r) => r.checks.find((c) => !c.ok);
  const facts = (r) => {
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    return JSON.parse(r.checks.find((c) => c.info)?.info ?? 'null');
  };
  const said = (r) => r.output.map((o) => o.text ?? o.lines.join('\n')).join('\n');

  it('compiles, renders, and shows the page', async () => {
    const r = await run(COUNTER);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.match(said(r), /<p>1<\/p>/);
  });

  it('puts a mistake in the template on its own line', async () => {
    for (const [from, to, message] of [
      ['{{ n }}', '{{ m }}', /line 13: 'm' is used in the template, but this component has nothing/],
      ['<p>{{ n }}</p>', '<Nope />', /line 13: 'Nope' is not a component this file knows/],
      ['<p>{{ n }}</p>', '<p>{{ n.foo }}</p>', /line 13: Property 'foo' does not exist on type 'number'/],
      ['<p>{{ n }}</p>', '<p>{{ n', /line 13: Interpolation end sign was not found/],
      ['<p>{{ n }}</p>', '<p v-else>x</p>', /line 13: v-else/],
      ['<p>{{ n }}</p>', '<p>{{ n + }}</p>', /line 13: Error parsing JavaScript expression/],
      ['<p>{{ n }}</p>', '<p v-foo>x</p>', /line 13: There is no directive v-foo/],
    ]) {
      const r = await run(COUNTER.replace(from, to));
      assert.equal(red(r)?.label, 'Your code compiles', to);
      assert.match(red(r).message, message);
    }
  });

  it('and a mistake in the script', async () => {
    for (const [from, to, message] of [
      ['n.value++', "n.value = 'x'", /line 7: Type 'string' is not assignable to type 'number'/],
      ['more() {', 'more( {', /line [67]: /],
      ['const n', 'export const n', /line 4: <script setup> cannot contain ES module exports/],
    ]) {
      const r = await run(COUNTER.replace(from, to));
      assert.match(red(r).message, message);
    }
  });

  it('checks props between files, with the line numbers of the buffer', async () => {
    const two = (use) => `// ==== file: Row.vue ====
<script setup lang="ts">
import type { Job } from './job';
defineProps<{ job: Job }>();
</script>
<template><li>{{ job.title }}</li></template>
// ==== file: job.ts ====
export interface Job { title: string }
// ==== file: App.vue ====
<script setup lang="ts">
import Row from './Row.vue';
</script>
<template>
  ${use}
</template>`;
    const none = 'export default async (ctx, t) => t.pass("ok")';
    const says = async (use) => red(await run(two(use), none))?.message;
    assert.equal(await says(`<Row :job="{ title: 'a' }" class="x" data-a="1" id="r" />`), undefined);
    assert.match(await says('<Row />'), /line 14: The prop 'job' is required, and it isn't given/);
    assert.match(await says('<Row :job="{ title: 1 }" />'), /line 14: Type 'number' is not assignable/);
    assert.match(await says(`<Row :job="{ title: 'a' }" colour="x" />`), /line 14: 'colour' does not exist/);
  });

  it('doesn’t type-check a template whose script is JavaScript, as in a project', async () => {
    const r = await run(
      `<script>
export default { data: () => ({ n: 0 }), methods: { more() { this.n++; } } };
</script>
<template><button @click="more">+</button><p>{{ n }}</p><i>{{ nothing }}</i></template>`,
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.match(said(r), /\[Vue warn\]: Property "nothing" was accessed during render/);
  });

  it('never updates a page for the learner', async () => {
    const r = await run(COUNTER.replace('const n = ref(0);', 'let n = { value: 0 }; void ref;').replace('{{ n }}', '{{ n.value }}'));
    assert.equal(red(r).got, '"0"');
  });

  it('reports an error in a handler and in the template, with the line', async () => {
    const r = await run(COUNTER.replace('n.value++;', "n.value++;\n  throw new Error('boom');"));
    assert.equal(red(r).label, 'Nothing crashed');
    assert.match(red(r).message, /boom \(your code, line 8\)/);
    const inTemplate = await run(COUNTER.replace('{{ n }}', '{{ (undefined as any).x }}'));
    assert.match(red(inTemplate).message, /your code, line 13/);
  });

  it('says which component is missing', async () => {
    const r = await run(`// ==== file: Other.vue ====\n${COUNTER}`);
    assert.match(red(r).message, /need App \(App\.vue\)/);
  });

  it('stops an endless loop, and works again', async () => {
    const r = await run(COUNTER.replace('n.value++', 'while (true) {}'), CHECKS, 3000);
    assert.equal(r.stopped, true);
    assert.equal((await run(COUNTER)).passed, true);
  });

  it('reads nothing outside the pack, and has no network', async () => {
    const r = await run(
      COUNTER.replace("import { ref } from 'vue';", "import { ref } from 'vue';\nimport { REPO } from '../../../scripts/playgrounds/shared.mjs';"),
    );
    assert.match(red(r).message, /line 3: Cannot find module/);
    const asks = await run(COUNTER.replace('n.value++', "void fetch('https://example.com')"));
    assert.match(asks.checks.at(-1).message, /The lab has no network/);
  });

  it('answers requests in the order the check likes, and sees a cancelled one', async () => {
    const r = await run(
      `export async function ask(url: string, signal?: AbortSignal) { return (await fetch(url, { signal })).json(); }`,
      `export default async function check(ctx, t) {
        const { ask } = await ctx.load('ask');
        const http = ctx.http();
        const stop = new AbortController();
        const got = [];
        ask('/a').then((x) => got.push(x));
        ask('/b').then((x) => got.push(x));
        ask('/c', stop.signal).catch((e) => got.push(e.name));
        await http.reply(http.all()[1], 'b');
        await http.reply(http.all()[0], 'a');
        stop.abort();
        await ctx.settle();
        t.info('facts', JSON.stringify([got, http.all().map((r) => r.cancelled)]));
      }`,
    );
    assert.deepEqual(facts(r), [['b', 'a', 'AbortError'], [false, false, true]]);
  });

  it('events reach parents under the virtual clock too', async () => {
    const r = await run(
      COUNTER.replace('<button type="button" @click="more">+</button>', '<div @click="more"><button @click="more">+</button></div>'),
      CHECKS.replace('const view', 'ctx.clock(); const view').replace("'1'", "'2'"),
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });

  it('runs the learner’s tests, and plants mistakes in a given file', async () => {
    const spec = `// ==== file: Sum.vue ====
<script setup lang="ts">
const { a, b } = defineProps<{ a: number; b: number }>();
</script>
<template><p>{{ a + b }}</p></template>
// ==== file: Sum.spec.ts ====
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import Sum from './Sum.vue';
describe('Sum', () => {
  it('adds', () => expect(mount(Sum, { props: { a: 1, b: 2 } }).text()).toBe('3'));
  it('waits', async () => {
    vi.useFakeTimers();
    const done = vi.fn();
    setTimeout(done, 5000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(done).toHaveBeenCalledOnce();
  });
});`;
    const checks = `export default async function check(ctx, t) {
      const plant = { file: 'Sum.vue', find: 'a + b', replace: 'a - b' };
      const { results, mutants } = await ctx.tests([plant]);
      t.info('facts', JSON.stringify([results, mutants[0]].map((rs) => rs.map((r) => !r.error))));
    }`;
    assert.deepEqual(facts(await run(spec, checks)), [[true, true], [false, true]]);
    const changed = await run(spec.replace('a + b', 'b + a'), checks);
    assert.equal(red(changed).label, 'Sum.vue is as it was given');
  });

  // What the predict steps teach.
  const LESSONS = join(root, 'lessons');
  const taskCode = (file, step) => {
    const text = readFileSync(join(LESSONS, file, 'lesson.md'), 'utf8').replace(/\r\n/g, '\n');
    const part = text.slice(text.indexOf(`## step ${step}\n`));
    return /### task\n[\s\S]*?```(?:ts|vue)\n([\s\S]*?)```/.exec(part)[1];
  };
  /** The task's component as App.vue; `body` uses `view` and returns the fact. */
  const ask = async (file, step, body) =>
    facts(
      await run(
        `// ==== file: App.vue ====\n${taskCode(file, step)}`,
        `export default async function check(ctx, t) {
          const { App } = await ctx.load('App');
          const view = await ctx.render(App);
          const fact = await (async () => { ${body} })();
          t.info('facts', JSON.stringify(fact));
        }`,
      ),
    );

  it('fact: setup runs once', async () => {
    assert.deepEqual(
      await ask(
        '01-components',
        'setup-once',
        "await view.click('button'); await view.click('button'); return [view.text('button'), ctx.logs()];",
      ),
      ['Clicked 0 times (2)', ['setup']],
    );
  });

  it('fact: a write past the proxy is not heard', async () => {
    assert.deepEqual(
      await ask(
        '03-reactivity',
        'two-objects',
        "await view.click('.a'); const a = view.text('p'); await view.click('.b'); return [a, view.text('p')];",
      ),
      ['0', '2'],
    );
  });

  it('fact: what watchEffect follows', async () => {
    const code = `import { ref, watchEffect } from 'vue';
const loadJob = async () => null;
export function useIt() {
${taskCode('04-watchers', 'watch-effect')}
return { id, language };
}`;
    const r = await run(
      code,
      `export default async function check(ctx, t) {
        const { useIt } = await ctx.load('useIt');
        const { result } = await ctx.setup(useIt);
        result.language.value = 'de';
        await ctx.settle();
        result.id.value = 2;
        await ctx.settle();
        t.info('facts', JSON.stringify(ctx.logs()));
      }`,
    );
    assert.deepEqual(facts(r), ['load 1', 'show in en', 'load 2', 'show in de']);
  });

  it('fact: state inside and outside a composable', async () => {
    const code = `import { ref } from 'vue';\n${taskCode('06-composables', 'shared-state')}`;
    const r = await run(
      code,
      `export default async function check(ctx, t) {
        const { useCounter } = await ctx.load('useCounter');
        const Show = { setup: useCounter, template: '<button @click="add">{{ mine }} / {{ total }}</button>' };
        const view = await ctx.host('<Show /><Show />', { components: { Show } });
        for (const i of [0, 0, 1]) await view.click(view.all('button')[i]);
        t.info('facts', JSON.stringify(view.texts('button')));
      }`,
    );
    assert.deepEqual(facts(r), ['2 / 3', '1 / 3']);
  });

  it('fact: the order of setup and mounted', async () => {
    const parent = taskCode('07-lifecycle', 'order').replace(/<!--.*?-->\n*/g, '');
    const r = await run(
      `// ==== file: Child.vue ====
<script setup lang="ts">
import { onMounted } from 'vue';
console.log('child setup');
onMounted(() => console.log('child mounted'));
</script>
<template><p>child</p></template>
// ==== file: Parent.vue ====
${parent}`,
      `export default async function check(ctx, t) {
        await ctx.render((await ctx.load('Parent')).Parent);
        t.info('facts', JSON.stringify(ctx.logs()));
      }`,
    );
    assert.deepEqual(facts(r), ['parent setup', 'child setup', 'child mounted', 'parent mounted']);
  });

  it('fact: a text field gives text', async () => {
    assert.equal(
      await ask('10-forms', 'number-field', "await view.type('input', '5'); return view.text('p');"),
      '51',
    );
  });

  it('fact: v-memo keeps what it was not told about', async () => {
    assert.deepEqual(
      await ask('12-performance', 'v-memo', "await view.click('button'); return view.texts('p');"),
      ['Vue: 4', 'React: 9', 'Go: 2'],
    );
  });

  it('fact: Vue 3 hears a new property', async () => {
    assert.equal(
      await ask('14-older-code', 'options-api', "await view.click('button'); return view.text('p');"),
      'Vue Developer in Pune',
    );
  });

  it('starts a new compiler when the old one was ended, and leaves none behind', async () => {
    const mine = await startHelper({ node: pinnedNode(), roots: [], env });
    const PID = 'export default async (ctx, t) => t.info("pid", String(ctx.compiler))';
    const pidOf = async (h) => Number((await h.run(jobOf(COUNTER, PID))).checks[0].info);
    const first = await pidOf(mine);
    assert.ok(alive(first));
    process.kill(first, 'SIGKILL');
    let again = null;
    for (let i = 0; i < 60 && !again?.passed; i++) {
      await sleep(500);
      again = await mine.run(jobOf(COUNTER, CHECKS));
    }
    assert.equal(again.passed, true, JSON.stringify(again.checks));
    const second = await pidOf(mine);
    assert.notEqual(second, first);
    await mine.stop();
    for (let i = 0; i < 20 && alive(second); i++) await sleep(100);
    assert.equal(alive(second), false);

    // A helper that is killed takes its compiler with it.
    const other = await startHelper({ node: pinnedNode(), roots: [], env });
    const third = await pidOf(other);
    other.child.kill('SIGKILL');
    for (let i = 0; i < 50 && alive(third); i++) await sleep(100);
    assert.equal(alive(third), false);
  });
});
