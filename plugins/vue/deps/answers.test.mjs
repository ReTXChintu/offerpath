// Other right answers must pass the steps' checks, and typical wrong ones must
// fail, with a line that says why. `plugins:verify` proves only the plugin's
// own solution and starter. Each answer is the solution with parts replaced.
//
//   node scripts/playgrounds/build-packs.mjs vue --install
//   node --test plugins/vue/deps/answers.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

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

const named = (dir, name) => join(dir, readdirSync(dir).find((n) => n.replace(/^\d+-/, '') === name));
function stepOf(key) {
  const [lesson, step] = key.split('/');
  const dir = named(join(named(join(root, 'lessons'), lesson), 'steps'), step);
  const read = (name) =>
    readFileSync(join(dir, readdirSync(dir).find((n) => n.startsWith(name))), 'utf8').replace(/\r\n/g, '\n');
  const lab = existsSync(join(dir, 'lab.json')) ? { 'lab.json': read('lab.json') } : {};
  return { solution: read('solution.'), checks: read('checks.js'), extra: lab };
}
/** One file of a buffer, replaced. */
const file = (name, text) => (code) => {
  const parts = code.split(/^(?=\/\/ ==== file: )/m);
  const i = parts.findIndex((p) => p.startsWith(`// ==== file: ${name} ====`));
  assert.ok(i >= 0, name);
  parts[i] = `// ==== file: ${name} ====\n${text.trim()}\n\n`;
  return parts.join('');
};
const swap =
  (...pairs) =>
  (code) => {
    for (const [from, to] of pairs) {
      assert.ok(code.includes(from), `not in the solution: ${from}`);
      code = code.replace(from, () => to);
    }
    return code;
  };

const RIGHT = {
  'components/first-component': {
    'a class as an array, years in a computed text': swap(
      [':class="{ strong: years >= 3 }"', `:class="[years > 2 ? 'strong' : '']"`],
      ["{{ years }} {{ years === 1 ? 'year' : 'years' }}", "{{ `${years} year${years === 1 ? '' : 's'}` }}"],
    ),
  },
  'templates/if-show-for': {
    'v-if, with the text in a ref': swap(
      ['const notesOpen = ref(false);', "const notesOpen = ref(false);\nconst notes = ref('');"],
      ['v-show="notesOpen"', 'v-if="notesOpen"'],
      ['<textarea ', '<textarea v-model="notes" '],
    ),
  },
  'reactivity/lost': {
    'a ref around the filter': file(
      'JobFilter.vue',
      `<script setup lang="ts">
import { ref } from 'vue';
const defaults = () => ({ city: 'Pune', years: 0 });
const filter = ref(defaults());
</script>
<template>
  <input v-model="filter.city" />
  <select v-model="filter.years"><option :value="0">any</option><option :value="3">3</option><option :value="5">5</option></select>
  <button type="button" @click="filter = defaults()">Reset</button>
  <p>Jobs in {{ filter.city }}, {{ filter.years }}+ years</p>
</template>`,
    ),
  },
  'watchers/watch': {
    'watchEffect with onWatcherCleanup': swap(
      ["import { ref, watch } from 'vue';", "import { onWatcherCleanup, ref, watchEffect } from 'vue';"],
      ['watch(\n  () => props.id,\n  async (id, _before, onCleanup) => {', 'watchEffect(\n  async () => {\n    const id = props.id;'],
      ['onCleanup(', 'onWatcherCleanup('],
      ['  { immediate: true },\n', ''],
    ),
  },
  'watchers/no-watcher': {
    'every, and a new list on writing': swap(
      ['count.value === jobs.value.length', 'jobs.value.every((job) => job.picked)'],
      ['for (const job of jobs.value) job.picked = picked;', 'jobs.value = jobs.value.map((job) => ({ ...job, picked }));'],
    ),
  },
  'props-events-slots/props-emits': {
    'withDefaults and $emit': file(
      'YearsPicker.vue',
      `<script setup lang="ts">
withDefaults(defineProps<{ label: string; years: number; max?: number }>(), { max: 10 });
defineEmits(['change']);
</script>
<template>
  <p>{{ label }}: {{ years }} years</p>
  <button class="less" :disabled="!years" @click="$emit('change', years - 1)">−</button>
  <button class="more" :disabled="years === max" @click="$emit('change', years + 1)">+</button>
</template>`,
    ),
  },
  'props-events-slots/v-model': {
    'a prop and an event by hand': swap(
      ['const skills = defineModel<string[]>({ required: true });', "const props = defineProps<{ modelValue: string[] }>();\nconst emit = defineEmits<{ 'update:modelValue': [skills: string[]] }>();\nconst skills = computed({ get: () => props.modelValue, set: (list) => emit('update:modelValue', list) });"],
      ["import { ref } from 'vue';", "import { computed, ref } from 'vue';"],
    ),
  },
  'lifecycle/cleanup': {
    'one interval for its whole life, listeners with a signal': file(
      'ConnectionBadge.vue',
      `<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
const online = ref(true);
const seconds = ref(0);
const gone = new AbortController();
let started = 0;
onMounted(() => {
  started = Date.now();
  const timer = setInterval(() => (seconds.value = Math.round((Date.now() - started) / 1000)), 1000);
  for (const type of ['online', 'offline'])
    window.addEventListener(type, () => { online.value = type === 'online'; started = Date.now(); seconds.value = 0; }, { signal: gone.signal });
  gone.signal.addEventListener('abort', () => clearInterval(timer));
});
onBeforeUnmount(() => gone.abort());
</script>
<template><p>{{ online ? 'Online' : 'Offline' }} for {{ seconds }} s</p></template>`,
    ),
  },
  'lifecycle/next-tick': {
    'a watcher that runs after the render': file(
      'EditableTitle.vue',
      `<script setup lang="ts">
import { ref, watch } from 'vue';
const title = ref('My search');
const draft = ref('');
const editing = ref(false);
const field = ref<HTMLInputElement | null>(null);
const button = ref<HTMLButtonElement | null>(null);
watch(editing, (now) => (now ? field.value?.select() : button.value?.focus()), { flush: 'post' });
watch(editing, (now) => now && field.value?.focus(), { flush: 'post' });
function edit() { draft.value = title.value; editing.value = true; }
function keep() { title.value = draft.value; editing.value = false; }
</script>
<template>
  <input v-if="editing" ref="field" v-model="draft" @keydown.enter="keep" @keydown.escape="editing = false" />
  <div v-else><h1>{{ title }}</h1><button ref="button" @click="edit">Edit</button></div>
</template>`,
    ),
  },
  'lifecycle/provide-inject': {
    'a text as the key, and a new list each time': swap(
      ["const MessagesKey: InjectionKey<Messages> = Symbol('messages');", "const MessagesKey = 'messages';"],
      ['inject(MessagesKey, null)', 'inject<Messages | null>(MessagesKey, null)'],
      ['void messages.value.push(text)', 'void (messages.value = [...messages.value, text])'],
    ),
  },
  'pinia/first-store': {
    'an option store': swap([
      /defineStore\([\s\S]*?\n\}\);\n/.exec(stepOf('pinia/first-store').solution)[0],
      `defineStore('saved-jobs', {
  state: () => ({ ids: [] as number[] }),
  getters: {
    count: (state) => state.ids.length,
    isSaved: (state) => (id: number) => state.ids.includes(id),
  },
  actions: {
    toggle(id: number) {
      if (this.isSaved(id)) this.ids.splice(this.ids.indexOf(id), 1);
      else this.ids.push(id);
    },
  },
});
`,
    ]),
  },
  'pinia/store-refs': {
    'the store in the template, and the loading flag as the guard': (code) =>
      file(
        'Header.vue',
        `<script setup lang="ts">
import { useApplications } from './applications';
const store = useApplications();
store.load();
</script>
<template><header>{{ store.count }} applications</header></template>`,
      )(swap(['    running ??= request();\n    return running;', '    if (loading.value) return;\n    return request();'])(code)),
  },
  'router/params': {
    'the parameter as a prop': (code) =>
      swap(['component: JobPage }', 'component: JobPage, props: true }'])(
        file(
          'JobPage.vue',
          `<script setup lang="ts">
import { jobs } from './jobs';
const { id } = defineProps<{ id: string }>();
const at = (n: number) => jobs.find((j) => j.id === n);
</script>
<template>
  <h1>{{ at(+id)?.title ?? 'No such job' }}</h1>
  <RouterLink v-if="at(+id + 1)" :to="'/jobs/' + (+id + 1)">Next job</RouterLink>
</template>`,
        )(code),
      ),
  },
  'router/guard': {
    'matched, and an address as text': swap(
      ['to.meta.requiresAuth && !session.user', 'to.matched.some((r) => r.meta.requiresAuth) && !session.user'],
      ["return { path: '/login', query: { back: to.fullPath } };", 'return `/login?back=${encodeURIComponent(to.fullPath)}`;'],
    ),
  },
  'router/lazy': {
    'push and another name for the rest': swap(
      ["router.replace('/offline')", "router.push({ path: '/offline' })"],
      ['/:rest(.*)*', '/:pathMatch(.*)'],
    ),
  },
  'forms/validation': {
    'the years as text, messages always in the page': swap(
      ['years: \'\' as number | \'\'', "years: ''"],
      ["const yearsOk = typeof years === 'number' && Number.isInteger(years) && years >= 0 && years <= 50;", 'const yearsOk = /^\\d+$/.test(years) && Number(years) <= 50;'],
      ['v-model.number="values.years"', 'v-model="values.years"'],
      ['<p v-if="touched.name && errors.name" class="name-error">{{ errors.name }}</p>', `<p class="name-error">{{ touched.name ? errors.name : '' }}</p>`],
    ),
  },
  'async/suspense': {
    'a key that starts over': file(
      'Overview.vue',
      `<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue';
import CompanyPanel from './CompanyPanel.vue';
import JobsPanel from './JobsPanel.vue';
const attempt = ref(1);
const failedAt = ref(0);
onErrorCaptured(() => { failedAt.value = attempt.value; return false; });
</script>
<template>
  <section v-if="failedAt === attempt"><p class="failed">Something went wrong</p><button @click="attempt++">Try again</button></section>
  <Suspense v-else :key="attempt">
    <section><CompanyPanel /><JobsPanel /></section>
    <template #fallback><p class="loading">Loading…</p></template>
  </Suspense>
</template>`,
    ),
  },
  'async/keep-alive': {
    'only the search is kept, the news is made new': swap(
      ['<KeepAlive>', '<KeepAlive include="SearchTab">'],
      ["import { onActivated, onDeactivated, ref } from 'vue';", "import { onMounted, onUnmounted, ref } from 'vue';"],
      ['onActivated(', 'onMounted('],
      ['onDeactivated(', 'onUnmounted('],
    ),
  },
  'performance/stable-props': {
    'without the format prop': swap(
      ['  format: { upper: boolean };\n', ''],
      ['{{ format.upper ? job.title.toUpperCase() : job.title }}', '{{ job.title.toUpperCase() }}'],
      ['const format = { upper: true };\n', ''],
      ['      :format="format"\n', ''],
    ),
  },
  'performance/shallow-ref': {
    'a copied array with one new entry': swap([
      'prices.value = prices.value.map((p) => (p.id === id ? { ...p, price } : p));',
      'const list = [...prices.value];\n    list[list.findIndex((p) => p.id === id)] = { id, price };\n    prices.value = list;',
    ]),
  },
  'older-code/migrate': {
    'still the Options API, with the new names': (code) =>
      file(
        'JobFinder.vue',
        `<script>
import SearchField from './SearchField.vue';
export default {
  components: { SearchField },
  data: () => ({ query: '', seconds: 0, jobs: [{ id: 1, title: 'Vue Developer' }, { id: 2, title: 'React Developer' }, { id: 3, title: 'Tech Lead' }] }),
  computed: {
    found() {
      return this.jobs.filter((job) => job.title.toLowerCase().includes(this.query.toLowerCase())).map((j) => j.title.toUpperCase());
    },
  },
  mounted() { this.timer = setInterval(() => this.seconds++, 1000); },
  beforeUnmount() { clearInterval(this.timer); },
};
</script>
<template><div><SearchField v-model="query" /><p class="open">{{ seconds }} s</p><ul><li v-for="t in found" :key="t">{{ t }}</li></ul></div></template>`,
      )(
        file(
          'SearchField.vue',
          `<script>
export default { props: { modelValue: { type: String, default: '' } }, emits: ['update:modelValue'] };
</script>
<template><input :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" /></template>`,
        )(code),
      ),
  },
  'project/search': {
    'one watcher that waits itself': swap([
      /const asked = ref\(''\);[\s\S]*?\nconst status/.exec(stepOf('project/search').solution)[0],
      `const state = ref<State>({ kind: 'searching' });
let asked: string | null = null;
let running = new AbortController();
async function search(text: string) {
  if (text === asked) return;
  asked = text;
  running.abort();
  const mine = (running = new AbortController());
  state.value = { kind: 'searching' };
  try {
    const r = await fetch('/api/jobs?' + new URLSearchParams({ q: text }), { signal: mine.signal });
    if (!r.ok) throw new Error();
    state.value = { kind: 'ready', jobs: await r.json() };
  } catch {
    if (!mine.signal.aborted) state.value = { kind: 'failed' };
  }
}
void search('');
watch(typed, (text, _, done) => {
  const timer = setTimeout(search, 250, text);
  done(() => clearTimeout(timer));
});

const status`,
    ]),
  },
  'project/board': {
    'new objects instead of changed ones': swap(
      ['    application.status = status;\n', '    const set = (to: Status) => (applications.value = applications.value.map((a) => (a.id === id ? { ...a, status: to } : a)));\n    set(status);\n'],
      ['      application.status = before;\n', '      set(before);\n'],
    ),
  },
};
RIGHT['composables/use-json'] = {
  'watchEffect and then': swap(
    ['toValue, watch,', 'toValue, watchEffect,'],
    [
      /  watch\([\s\S]*?\n  \);\n/.exec(stepOf('composables/use-json').solution)[0],
      `  watchEffect((onCleanup) => {
    const c = new AbortController();
    onCleanup(() => c.abort());
    loading.value = true;
    error.value = null;
    fetch(toValue(url), { signal: c.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then((json) => { data.value = json; loading.value = false; })
      .catch((e) => { if (!c.signal.aborted) { error.value = e; loading.value = false; } });
  });
`,
    ],
  ),
};

/** Wrong answers, with what the first red line has to say. */
const WRONG = {
  'templates/if-show-for': {
    'v-if and no memory': [swap(['v-show="notesOpen"', 'v-if="notesOpen"']), /The text is gone/],
  },
  'templates/keys': {
    'a new key every time': [swap([':key="candidate.id"', ':key="Math.random()"']), /note is still beside Ravi|Ravi’s row/],
  },
  'reactivity/computed': {
    'a watcher on everything': [
      swap(
        ["import { computed, ref } from 'vue';", "import { ref, watchEffect, type Ref } from 'vue';"],
        ['const visible = computed(() => filterJobs(jobs.value, query.value));', 'const visible: Ref<{ id: number; title: string }[]> = ref([]);\nwatchEffect(() => { void note.value; visible.value = filterJobs(jobs.value, query.value); });'],
      ),
      /Typing a note/,
    ],
  },
  'reactivity/tiny-reactivity': {
    'every write runs every effect': [swap(['readers.get(object)?.get(key)', '[...(readers.get(object)?.values() ?? [])].flatMap((s) => [...s])']), /never read/],
    'no comparison': [swap(['if (!Object.is(old, value)) trigger', 'trigger']), /same value/],
  },
  'watchers/watch': {
    'the old request goes on': [swap(['onCleanup(() => controller.abort());', 'void onCleanup;']), /cancelled/],
    'the value instead of a getter': [swap(['() => props.id,', 'props.id,']), /compiles/],
  },
  'props-events-slots/props-emits': {
    'its own copy': [
      swap(
        ["const emit = defineEmits<{ change: [years: number] }>();", "const emit = defineEmits<{ change: [years: number] }>();\nimport { ref } from 'vue';\nconst own = ref(years);\nconst more = () => emit('change', ++own.value);"],
        ['{{ years }} years', '{{ own }} years'],
        [`@click="emit('change', years + 1)"`, '@click="more"'],
      ),
      /until the parent changes it/,
    ],
  },
  'composables/use-json': {
    'an old run ends the loading': [swap(['      if (!signal.aborted) loading.value = false;', '      loading.value = false;']), /doesn’t end the loading/],
    'read once': [swap(['() => toValue(url),', '((address) => () => address)(toValue(url)),']), /A new URL is loaded/],
  },
  'lifecycle/cleanup': {
    'the interval is cleared, the listeners stay': [swap(["  window.removeEventListener('online', changed);\n  window.removeEventListener('offline', changed);\n", '']), /And no listener|no interval/],
  },
  'lifecycle/provide-inject': {
    'one list for the whole app': [
      swap(["export function provideMessages(): Messages {\n  const messages = ref<string[]>([]);", "const messages = ref<string[]>([]);\nexport function provideMessages(): Messages {"]),
      /Another area/,
    ],
    'the list can be written': [swap(['messages: readonly(messages)', 'messages']), /Nobody can change/],
  },
  'pinia/store-refs': {
    'the failed promise is kept': [swap(['      running = null;\n', '']), /tries again/],
  },
  'router/guard': {
    'any address in back': [swap(["typeof back === 'string' && /^\\/(?![/\\\\])/.test(back)", "typeof back === 'string' && back.startsWith('/')"]), /another site without https/],
  },
  'forms/validation': {
    'an empty field is 0': [swap(["const yearsOk = typeof years === 'number' && Number.isInteger(years) && years >= 0 && years <= 50;", 'const yearsOk = Number.isInteger(Number(years)) && Number(years) >= 0 && Number(years) <= 50;']), /every error/],
  },
  'async/keep-alive': {
    'kept, and never paused': [swap(['onActivated(', 'onMounted('], ['onDeactivated(', 'onUnmounted('], ['{ onActivated, onDeactivated, ref }', '{ onMounted, onUnmounted, ref }']), /While it is hidden/],
  },
  'async/suspense': {
    'the error goes on': [swap(['  return false;\n', '']), /error ends there/],
  },
  'performance/stable-props': {
    'the object is still made for each render': [swap([':format="format"', ':format="{ ...format }"']), /renders no row|rows that change/],
  },
  'performance/shallow-ref': {
    'triggerRef after a change in place': [
      swap(
        ["import { computed, shallowRef } from 'vue';", "import { computed, shallowRef, triggerRef } from 'vue';"],
        ['prices.value = prices.value.map((p) => (p.id === id ? { ...p, price } : p));', 'prices.value.find((p) => p.id === id)!.price = price;\n    triggerRef(prices);'],
      ),
      /given objects/,
    ],
  },
  'project/search': {
    'no cancelling': [swap(['{ signal });', '{});']), /cancels the older/],
    'the text isn’t encoded': [swap(['${encodeURIComponent(text)}', '${text}']), /Special characters/],
  },
  'project/form': {
    'only the button is disabled': [swap(['  if (saving) return;\n', '']), /Enter emits nothing/],
  },
  'project/board': {
    'a copy of the whole list comes back': [
      swap(
        ['    const before = application.status;\n', '    const before = JSON.parse(JSON.stringify(applications.value));\n'],
        ['      application.status = before;\n', '      applications.value = before;\n'],
      ),
      /only that one/,
    ],
  },
};

describe('other answers', () => {
  let helper;
  before(async () => {
    assert.ok(existsSync(join(root, 'node_modules', 'vue')), 'Run: node scripts/playgrounds/build-packs.mjs vue --install');
    helper = await startHelper({ node: pinnedNode(), roots: [root], env });
  });
  after(() => helper?.stop());

  const run = (key, change) => {
    const { solution, checks, extra } = stepOf(key);
    const code = change(solution);
    assert.notEqual(code, solution);
    return helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      services: 'harness/services.mjs',
      timeoutMs: 20_000,
      memoryMb: 384,
      setupTimeoutMs: 120_000,
      step: { id: 's', key, checks, extra },
      code,
    });
  };

  for (const [key, answers] of Object.entries(RIGHT))
    for (const [what, change] of Object.entries(answers))
      it(`right: ${key}, ${what}`, async () => {
        const r = await run(key, change);
        assert.deepEqual(r.checks.filter((c) => !c.ok), []);
      });
  for (const [key, answers] of Object.entries(WRONG))
    for (const [what, [change, reason]] of Object.entries(answers))
      it(`wrong: ${key}, ${what}`, async () => {
        const r = await run(key, change);
        const first = r.checks.find((c) => !c.ok);
        assert.ok(first, 'it passed');
        assert.match(`${first.label} ${first.message}`, reason);
      });
});
