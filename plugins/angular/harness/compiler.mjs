// The Angular plugin's compiler: one long-lived process per Node helper
// (started by services.mjs; docs/learn.md, "Node plugins").
//
// It is Angular's own ahead-of-time compiler (compiler-cli's NgtscProgram, what
// `ng build` runs) with strict templates, so an error in a template is found
// before anything runs, on its own line: a misspelled property, an input that
// doesn't exist, a missing required input, a wrong type. Starting it takes
// seconds (TypeScript, the DOM's and Angular's declarations); once warm, a
// compile takes a few hundred milliseconds, because everything but the
// learner's files is kept.
//
//   node compiler.mjs <root> <pipe>
//
// It listens on a named pipe (a Unix socket elsewhere), one JSON line in, one
// out: { sets: [{ files: [{ name, text }] }], errors?: boolean } →
// { sets: [{ files: [{ name, js }], problems: [{ file, line, column, code,
// message, error }] }], pid }. Several sets are compiled at once: the copies of the
// learner's files with a mistake planted in each. It reads nothing outside
// the pack's node_modules, and writes no file.
import { enableCompileCache, flushCompileCache } from 'node:module';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import readline from 'node:readline';

const [root, pipe] = process.argv.slice(2);
enableCompileCache(join(root, 'runs', 'compile-cache'));
const { default: ts } = await import('typescript');
const { NgtscProgram } = await import('@angular/compiler-cli');

const slash = (p) => p.split('\\').join('/');
const SRC = `${slash(resolve(root))}/lab-src`;
const PACK = `${slash(resolve(root))}/node_modules/`;

const options = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ES2022,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
  types: [],
  strict: true,
  skipLibCheck: true,
  // As `ng new` and the Angular CLI set them.
  experimentalDecorators: true,
  useDefineForClassFields: false,
  strictTemplates: true,
  strictInjectionParameters: true,
  strictInputAccessModifiers: true,
  inlineSourceMap: true,
  inlineSources: true,
  rootDir: SRC,
  outDir: `${SRC}/out`,
};

const base = ts.createCompilerHost(options, true);
const libraries = new Map();
let sources = new Map();
let emitted = new Map();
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
    if (own !== undefined) return ts.createSourceFile(f, own, languageVersion, true);
    let sf = libraries.get(f);
    if (!sf && isPack(f)) {
      sf = base.getSourceFile(f, languageVersion);
      if (sf) libraries.set(f, sf);
    }
    return sf;
  },
  writeFile: (f, text) => void emitted.set(slash(f), text),
};

/** NG8002 for Angular's own diagnostics (they are numbered -99…), TS2339 for TypeScript's. */
const codeOf = (d) =>
  d.code < 0 ? `NG${String(d.code).replace(/^-99/, '').padStart(4, '0')}` : `TS${d.code}`;

function problemOf(d) {
  const f = slash(d.file.fileName).slice(SRC.length + 1);
  const { line, character } = ts.getLineAndCharacterOfPosition(d.file, d.start ?? 0);
  return {
    set: Number(/^s(\d+)\//.exec(f)?.[1] ?? 0),
    file: f.replace(/^s\d+\//, ''),
    line: line + 1,
    column: character + 1,
    code: codeOf(d),
    message: ts.flattenDiagnosticMessageText(d.messageText, '\n').trim(),
    error: d.category === ts.DiagnosticCategory.Error,
  };
}

/** `./jobs` → `./jobs.js`: Node wants the file's real name. */
function nodeImports(js, name, names) {
  const dir = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '';
  return js.replace(
    /(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.\.?\/[^"']+)\2/g,
    (all, before, quote, spec) => {
      const target = slash(join(dir, spec)).replace(/^\.\//, '');
      return names.has(`${target.replace(/\.js$/, '')}.ts`)
        ? `${before}${quote}${spec.replace(/\.js$/, '')}.js${quote}`
        : all;
    },
  );
}

let previous;
function compile(sets, wantErrors) {
  sources = new Map(
    sets.flatMap(({ files }, i) => files.map((f) => [`${SRC}/s${i}/${f.name}`, f.text])),
  );
  emitted = new Map();
  const program = new NgtscProgram([...sources.keys()], options, host, previous);
  previous = program;
  const found = [];
  const add = (list) => found.push(...list.filter((d) => d.file && sources.has(slash(d.file.fileName))));
  add(program.getTsSyntacticDiagnostics());
  const broken = found.length > 0;
  if (!broken && wantErrors) {
    add(program.getTsSemanticDiagnostics());
    add(program.getNgStructuralDiagnostics());
    add(program.getNgSemanticDiagnostics());
  }
  if (!broken) program.emit({ forceEmit: true });
  const problems = found.map(problemOf);
  return sets.map(({ files }, i) => {
    const names = new Set(files.map((f) => f.name));
    return {
      problems: problems
        .filter((p) => p.set === i)
        .sort((a, b) => a.line - b.line || a.column - b.column),
      files: files.map((f) => ({
        name: f.name.replace(/\.ts$/, '.js'),
        js: nodeImports(
          emitted.get(`${SRC}/out/s${i}/${f.name.replace(/\.ts$/, '.js')}`) ?? '',
          f.name,
          names,
        ),
      })),
    };
  });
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

const WARM = `import { Component, inject, input, output, signal } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { HttpClient, provideHttpClient } from '@angular/common/http';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink, provideRouter } from '@angular/router';
import { of, switchMap } from 'rxjs';
@Component({ selector: 'app-warm-row', template: '<li (click)="picked.emit(name())">{{ name() }}</li>' })
export class Row { readonly name = input.required<string>(); readonly picked = output<string>(); }
@Component({ selector: 'app-warm', imports: [Row, AsyncPipe, ReactiveFormsModule, RouterLink],
  template: '@for (n of names(); track n) { <app-warm-row [name]="n" (picked)="last = $event" /> } {{ later | async }} <input [formControl]="field" (input)="last = $any($event.target).value" /> <a routerLink="/">x</a>' })
export class Warm { private readonly http = inject(HttpClient); readonly names = signal(['a']); last = ''; field = new FormControl('');
  readonly later = of(1).pipe(switchMap(() => this.http.get<string>('/x'))); }
export const providers = [provideHttpClient(), provideRouter([])];
`;
compile([{ files: [{ name: 'main.ts', text: WARM }] }], true);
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
