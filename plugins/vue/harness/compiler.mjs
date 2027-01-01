// The Vue plugin's compiler: one long-lived process per Node helper (started
// by services.mjs; docs/learn.md, "Node plugins").
//
// It does what a Vue project's build does, in one place:
//
// - Vue's own compiler (compiler-sfc, what Vite's Vue plugin runs) turns each
//   .vue file into a script and a render function;
// - Vue's language tools (@vue/language-core, what vue-tsc runs) turn the same
//   file into TypeScript that also holds the template's expressions, so
//   TypeScript checks the template too: a misspelled property, an unknown
//   component, a missing required prop, a wrong type.
//
// Every problem comes back with the learner's own line. Starting takes seconds
// (TypeScript, the DOM's and Vue's declarations); once warm, a compile takes a
// few hundred milliseconds, because everything but the learner's files is kept.
//
//   node compiler.mjs <root> <pipe>
//
// It listens on a named pipe (a Unix socket elsewhere), one JSON line in, one
// out: { sets: [{ files: [{ name, text }] }], errors?: boolean } →
// { sets: [{ files: [{ name, js }], problems: [{ file, line, column, code,
// message }] }], pid }. Several sets are compiled at once: the copies of the
// learner's files with a mistake planted in each. It reads nothing outside
// the pack's node_modules, and writes no file.
import { enableCompileCache, flushCompileCache } from 'node:module';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import readline from 'node:readline';

const [root, pipe] = process.argv.slice(2);
enableCompileCache(join(root, 'runs', 'compile-cache'));
const { default: ts } = await import('typescript');
const { language, remapping, sfc } = await import('vue-lab-compiler');

const slash = (p) => p.split('\\').join('/');
const SRC = `${slash(resolve(root))}/lab-src`;
const PACK = `${slash(resolve(root))}/node_modules/`;

const options = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
  types: [],
  // As create-vue sets them (@vue/tsconfig).
  strict: true,
  jsx: ts.JsxEmit.Preserve,
  jsxImportSource: 'vue',
  noImplicitThis: true,
  verbatimModuleSyntax: true,
  useDefineForClassFields: true,
  skipLibCheck: true,
  noEmit: true,
  allowJs: true,
};

const vueOptions = {
  ...language.getDefaultCompilerOptions(3.5, 'vue', false, `${PACK}@vue/language-core/types`),
  // Stricter than a new project: a misspelled component or prop is a red line, not a silent blank.
  checkUnknownComponents: true,
  checkUnknownProps: true,
  checkUnknownDirectives: true,
  strictVModel: true,
  // An attribute that falls through to the root element is known there.
  fallthroughAttributes: true,
  dataAttributes: ['data-*'],
  isDataAttribute: (name) => name.startsWith('data-'),
};
const vuePlugin = language.createVueLanguagePlugin(ts, options, vueOptions);
sfc.registerTS(() => ts);

const base = ts.createCompilerHost(options, true);
const libraries = new Map();
/** The program's files: the learner's .ts files, and `Name.vue.ts` (or .js) for each .vue file. */
let sources = new Map();
let parsed = new Map();
const isPack = (f) => slash(f).toLowerCase().startsWith(PACK.toLowerCase());
const host = {
  ...base,
  fileExists: (f) => sources.has(slash(f)) || (isPack(f) && base.fileExists(f)),
  readFile: (f) => sources.get(slash(f)) ?? (isPack(f) ? base.readFile(f) : undefined),
  directoryExists: (d) => {
    const dir = `${slash(d)}/`;
    if (`${SRC}/`.startsWith(dir)) return true;
    for (const f of sources.keys()) if (f.startsWith(dir)) return true;
    return isPack(dir) && (base.directoryExists?.(d) ?? true);
  },
  getDirectories: () => [],
  realpath: (f) => f,
  getCurrentDirectory: () => SRC,
  getSourceFile: (f, languageVersion) => {
    const own = sources.get(slash(f));
    if (own !== undefined) {
      const old = parsed.get(slash(f));
      if (old?.text === own) return old;
      const sf = ts.createSourceFile(f, own, languageVersion, true);
      parsed.set(slash(f), sf);
      return sf;
    }
    let sf = libraries.get(f);
    if (!sf && isPack(f)) {
      sf = base.getSourceFile(f, languageVersion);
      if (sf) libraries.set(f, sf);
    }
    return sf;
  },
  writeFile: () => undefined,
};

/** Line and column (from 1) of an offset. */
function placeOf(text, offset) {
  const before = text.slice(0, offset);
  const at = before.lastIndexOf('\n');
  return { line: before.split('\n').length, column: offset - at };
}

/** A .vue file as TypeScript, with the way back to the learner's text. */
function virtual(file, text) {
  const snapshot = {
    getText: (a, b) => text.slice(a, b),
    getLength: () => text.length,
    getChangeRange: () => undefined,
  };
  const code = vuePlugin.createVirtualCode(file, 'vue', snapshot, { getAssociatedScript: () => undefined });
  const service = code && vuePlugin.typescript.getServiceScript(code);
  if (!service) return null;
  const generated = service.code.snapshot;
  const map = new language.SourceMap(service.code.mappings);
  return {
    // `<script>` without lang="ts" is JavaScript: as in a project, its template isn't type-checked.
    extension: service.extension,
    text: generated.getText(0, generated.getLength()),
    toSource: (d) => {
      const report = (data) => language.shouldReportDiagnostics(data, 'ts', String(d.code));
      for (const [start] of map.toSourceRange(d.start, d.start + d.length, true, report)) return start;
      return undefined;
    },
  };
}

const flat = (d) => ts.flattenDiagnosticMessageText(d.messageText, '\n').trim();

/** `./jobs` → `./jobs.js`, `./Job.vue` → `./Job.vue.js`: Node wants the file's real name. */
function nodeImports(js, name, names) {
  const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '';
  return js.replace(
    /(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.\.?\/[^"']+)\2/g,
    (all, before, quote, spec) => {
      const target = slash(join(dir, spec)).replace(/^\.\//, '');
      if (names.has(target) && target.endsWith('.vue')) return `${before}${quote}${spec}.js${quote}`;
      const plain = spec.replace(/\.(js|ts)$/, '');
      return names.has(`${target.replace(/\.(js|ts)$/, '')}.ts`)
        ? `${before}${quote}${plain}.js${quote}`
        : all;
    },
  );
}

/** TypeScript → JavaScript, with a source map to the learner's file (through Vue's own map). */
function toJs(code, name, vueMap, names, source) {
  const out = ts.transpileModule(code, {
    fileName: `${name}.ts`,
    compilerOptions: { ...options, noEmit: false, allowJs: false, sourceMap: true },
  });
  const own = JSON.parse(out.sourceMapText);
  let map = own;
  if (vueMap) map = remapping([own, vueMap], () => null);
  const final = {
    version: 3,
    sources: [source],
    sourcesContent: [null],
    names: [],
    mappings: map.mappings,
  };
  const text = nodeImports(out.outputText, name, names).replace(/\n\/\/# sourceMappingURL=.*\s*$/, '\n');
  return `${text}\n//# sourceMappingURL=data:application/json;base64,${Buffer.from(JSON.stringify(final)).toString('base64')}\n`;
}

/** The line a compiler-sfc error means: its code frame marks it with ^^^ (the longest mark, if it spans lines). */
function lineOfFrame(message) {
  let best = null;
  const lines = String(message).split('\n');
  lines.forEach((l, i) => {
    const mark = /^\s*\|\s*(\^+)/.exec(l)?.[1].length;
    const line = Number(/^\s*(\d+)\s*\|/.exec(lines[i - 1] ?? '')?.[1]);
    if (mark && line && mark > (best?.mark ?? 0)) best = { mark, line };
  });
  return best?.line ?? null;
}

const cleanVue = (message) =>
  String(message)
    .split('\n')[0]
    .replace(/^\[@?vue\/compiler-sfc\]\s*/, '')
    .replace(/\s*\(\d+:\d+\)$/, '')
    .trim();

/** One .vue file through Vue's compiler: three small modules, or its problems. */
function compileVue(name, text, names, set) {
  const problems = [];
  const add = (error, fallbackLine = 1) => {
    const loc = error.loc?.start;
    problems.push({
      file: name,
      line: loc?.offset !== undefined && loc.line ? loc.line : (lineOfFrame(error.message) ?? fallbackLine),
      column: loc?.column ?? 1,
      code: 'Vue',
      message: cleanVue(error.message ?? error),
    });
  };
  const id = name.replace(/[^\w]/g, '').toLowerCase();
  const { descriptor, errors } = sfc.parse(text, { filename: `${SRC}/s${set}/${name}`, sourceMap: true });
  // An unclosed {{ swallows the rest of the file: every tag then seems unclosed as well.
  const swallowed = errors.find((e) => /^Interpolation end sign/.test(e.message));
  (swallowed ? [swallowed] : errors).forEach((e) => add(e));
  if (problems.length) return { problems, files: [] };

  const source = `/lab/s${set}/${name}`;
  const scoped = descriptor.styles.some((s) => s.scoped);
  const files = [];
  let bindings;
  let script = 'export default {}\n';
  if (descriptor.script || descriptor.scriptSetup) {
    try {
      const out = sfc.compileScript(descriptor, {
        id,
        isProd: false,
        inlineTemplate: false,
        sourceMap: true,
        fs: { fileExists: host.fileExists, readFile: (f) => host.readFile(f) ?? '' },
      });
      bindings = out.bindings;
      const hasDefault =
        descriptor.scriptSetup ||
        out.scriptAst?.some(
          (n) =>
            n.type === 'ExportDefaultDeclaration' ||
            (n.type === 'ExportNamedDeclaration' &&
              n.specifiers.some((e) => e.exported.name === 'default')),
        );
      // A plain <script> may only have side effects or named exports.
      script = toJs(out.content + (hasDefault ? '' : '\nexport default {};'), name, out.map, names, source);
    } catch (e) {
      add(e, (descriptor.scriptSetup ?? descriptor.script).loc.start.line);
    }
  }
  files.push({ name: `${name}.script.js`, js: script });
  let render = 'export const render = undefined;\n';
  if (descriptor.template) {
    const out = sfc.compileTemplate({
      source: descriptor.template.content,
      ast: descriptor.template.ast,
      filename: `${SRC}/s${set}/${name}`,
      id,
      scoped,
      isProd: false,
      inMap: descriptor.template.map,
      compilerOptions: {
        bindingMetadata: bindings,
        expressionPlugins: ['typescript'],
        scopeId: scoped ? `data-v-${id}` : undefined,
      },
    });
    for (const e of out.errors) add(typeof e === 'string' ? { message: e } : e, descriptor.template.loc.start.line);
    if (!out.errors.length) render = toJs(out.code, name, out.map, names, source);
  }
  files.push({ name: `${name}.render.js`, js: render });
  files.push({
    name: `${name}.js`,
    js: [
      `import component from './${name.split('/').pop()}.script.js';`,
      `import { render } from './${name.split('/').pop()}.render.js';`,
      `if (render) component.render = render;`,
      scoped ? `component.__scopeId = 'data-v-${id}';` : '',
      `component.__file = ${JSON.stringify(name)};`,
      `component.__name ??= ${JSON.stringify(name.replace(/^.*\/|\.vue$/g, ''))};`,
      `export * from './${name.split('/').pop()}.script.js';`,
      `export default component;`,
      '',
    ].join('\n'),
  });
  return { problems, files };
}

let previous;
function compile(sets, wantErrors) {
  sources = new Map();
  const vueCode = new Map();
  const texts = new Map();
  sets.forEach(({ files }, i) => {
    for (const f of files) {
      const path = `${SRC}/s${i}/${f.name}`;
      texts.set(path, f.text);
      if (!f.name.endsWith('.vue')) {
        sources.set(path, f.text);
        continue;
      }
      const made = wantErrors ? virtual(path, f.text) : null;
      // compiler-sfc reads imported prop types from other .vue files by their real name.
      sources.set(path, f.text);
      if (made) {
        sources.set(`${path}${made.extension}`, made.text);
        vueCode.set(`${path}${made.extension}`, made);
      }
    }
  });
  parsed = new Map([...parsed].filter(([f]) => sources.has(f)));

  const compiled = sets.map(({ files }, i) => {
    const names = new Set(files.map((f) => f.name));
    const out = { problems: [], files: [] };
    for (const f of files) {
      if (f.name.endsWith('.vue')) {
        const r = compileVue(f.name, f.text, names, i);
        out.problems.push(...r.problems);
        out.files.push(...r.files);
      } else {
        out.files.push({
          name: f.name.replace(/\.ts$/, '.js'),
          js: toJs(f.text, f.name, null, names, `/lab/s${i}/${f.name}`),
        });
      }
    }
    return out;
  });

  if (wantErrors) {
    const roots = [...sources.keys()].filter((f) => !f.endsWith('.vue'));
    const program = ts.createProgram({ rootNames: roots, options, host, oldProgram: previous });
    previous = program;
    const add = (list, skip) => {
      for (const d of list) {
        const f = d.file && slash(d.file.fileName);
        if (!f || !sources.has(f)) continue;
        const made = vueCode.get(f);
        const path = made ? f.slice(0, -made.extension.length) : f;
        const start = made ? made.toSource(d) : d.start;
        if (start === undefined) continue;
        const [, set, name] = /^s(\d+)\/(.*)$/.exec(path.slice(SRC.length + 1));
        const place = placeOf(texts.get(path), start);
        if (skip?.(set, name)) continue;
        compiled[set].problems.push({ file: name, ...place, code: `TS${d.code}`, message: flat(d) });
      }
    };
    const files = roots.map((f) => program.getSourceFile(f));
    // Vue's words for a mistake it names itself, TypeScript's for the rest.
    const named = compiled.map((c) => new Set(c.problems.map((p) => p.file)));
    add(
      files.flatMap((f) => program.getSyntacticDiagnostics(f)),
      (set, name) => named[set].has(name),
    );
    if (compiled.every((c) => !c.problems.length))
      add(files.flatMap((f) => program.getSemanticDiagnostics(f)));
  }
  for (const c of compiled) {
    const seen = new Set();
    c.problems = c.problems
      .sort((a, b) => a.line - b.line || a.column - b.column)
      .filter((p) => {
        const key = `${p.line}:${p.code}:${p.message}`;
        return !seen.has(key) && seen.add(key);
      });
  }
  return compiled;
}

function answer({ sets, errors = true }) {
  try {
    return { sets: compile(sets, errors) };
  } catch {
    // Whatever the last program left behind can't be the reason twice.
    previous = undefined;
    try {
      return { sets: compile(sets, errors) };
    } catch (e) {
      previous = undefined;
      return { crash: String(e?.message ?? e).split('\n')[0] };
    }
  }
}

const WARM = `<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { defineStore, storeToRefs } from 'pinia';
import { RouterLink, useRoute } from 'vue-router';
import { mount } from '@vue/test-utils';
import { expect } from 'vitest';
import Row from './Row.vue';
const { start = 0 } = defineProps<{ start?: number }>();
const emit = defineEmits<{ picked: [name: string] }>();
const model = defineModel<string>();
const n = ref(start);
const twice = computed(() => n.value * 2);
const useNames = defineStore('names', () => { const names = ref<string[]>(['a']); return { names }; });
const { names } = storeToRefs(useNames());
watch(n, (now) => emit('picked', String(now)));
onMounted(() => expect(mount(Row, { props: { name: useRoute().path } }).text()).toBe(''));
</script>
<template>
  <input v-model="model" @input="n++" />
  <ul><Row v-for="name in names" :key="name" :name="name" @click="emit('picked', name)">{{ twice }}</Row></ul>
  <RouterLink to="/">home</RouterLink>
</template>
`;
const ROW = `<script setup lang="ts">
defineProps<{ name: string }>();
</script>
<template><li>{{ name }}<slot /></li></template>
`;
const warm = compile(
  [{ files: [{ name: 'Warm.vue', text: WARM }, { name: 'Row.vue', text: ROW }] }],
  true,
);
if (warm[0].problems.length) process.stderr.write(`${JSON.stringify(warm[0].problems)}\n`);
flushCompileCache();

createServer((socket) => {
  socket.on('error', () => undefined);
  readline.createInterface({ input: socket }).on('line', (line) => {
    // services.mjs ends a compile that never does; it hears of it before the work blocks this process.
    process.send?.({ type: 'busy' }, () => {
      const reply = JSON.stringify({ ...answer(JSON.parse(line)), pid: process.pid });
      process.send?.({ type: 'idle' });
      socket.write(`${reply}\n`);
    });
  });
}).listen(pipe, () => process.send?.({ type: 'ready' }));
// The helper went away: so does its compiler.
process.on('disconnect', () => process.exit(0));
