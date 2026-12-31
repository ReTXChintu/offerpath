// The Kubernetes plugin's check harness, run by Offerpath's Node helper in a
// child process per check (docs/learn.md, "Node plugins"). No cluster runs and
// nothing is installed: the learner's YAML is read (yaml.mjs), checked against
// the real Kubernetes schemas and the API server's rules (manifest.mjs), and
// applied to a simulated cluster on a virtual clock (cluster.mjs).
//
// The buffer is one or more files. Text before the first marker line is the
// step's main file (`export const main`, "app.yaml" by default); the others
// follow a line `# ==== file: base/service.yaml ====`. Line numbers in messages
// are the editor's. A step can also be JavaScript (`ctx.load`).
//
// A step's checks.js is a real ES module:
//
//   export default async function check(ctx, t) {
//     const c = ctx.cluster({ images: { 'acme/api:1.0': { port: 3000 } } });
//     if (!ctx.apply(c)) return;                 // red lines in kubectl's words
//     c.run(60_000);
//     t.equal(c.network.endpoints('api').length, 3, 'The Service has 3 endpoints');
//     ctx.show('kubectl get pods', c.kubectl.get('Pod'));
//   }
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { createCluster } from './cluster.mjs';
import { helmTemplate } from './helm.mjs';
import { createKubectl } from './kubectl.mjs';
import { kustomize } from './kustomize.mjs';
import { admit } from './manifest.mjs';
import * as quantity from './quantity.mjs';
import { readYaml, toYaml } from './yaml.mjs';

const CHECK_TIMEOUT_MS = 15_000;
const LEARNER = 'main.mjs';
export const FILE_MARK = /^\s*(?:#|\/\/)\s*====\s*file:\s*(.+?)\s*====\s*$/;

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 300 ? s.slice(0, 297) + '...' : s;
};
/** " (line N)", or nothing. */
export const at = (line) => (line ? ` (line ${line})` : '');

/** The editor's buffer as `{ name: { text, offset } }`; `offset` is the lines before the file's first. */
export function splitFiles(code, main = 'app.yaml') {
  const lines = String(code ?? '').replace(/\r\n?/g, '\n').split('\n');
  const files = {};
  let current = main;
  let start = 0;
  let body = [];
  const marked = lines.some((l) => FILE_MARK.test(l));
  const flush = () => {
    if (current === main && start === 0 && marked && !body.some((l) => l.trim() && !l.trim().startsWith('#'))) return;
    files[current] = { text: body.join('\n'), offset: start };
  };
  lines.forEach((line, i) => {
    const m = FILE_MARK.exec(line);
    if (!m) return void body.push(line);
    flush();
    current = m[1].trim().replace(/^\.\//, '');
    start = i + 1;
    body = [];
  });
  flush();
  return files;
}

export function makeTester() {
  const results = [];
  const add = (r) => {
    results.push({ id: `check-${results.length + 1}`, ...r });
    return r.ok;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(actual, expected)
      ? add({ label, ok: true })
      : add({ label, ok: false, expected: show(expected), got: show(actual), message: failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.` });
  return {
    results,
    ok: (cond, label, failMessage) => add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') => add(v?.ok ? { label, ok: true, ...(v.message ? { message: v.message } : {}) } : { label, ok: false, message: v?.message || 'The check failed.' }),
  };
}

const sentence = (e) => `${e.message}${at(e.line)}${e.hint ? `. ${e.hint[0].toUpperCase()}${e.hint.slice(1)}` : ''}`;

/** The objects of some files as the API server takes them: `{ objects, errors }`. */
export function readManifests(files, { root, namespace = 'default' }) {
  const objects = [];
  const errors = [];
  for (const [name, f] of Object.entries(files)) {
    const { docs, error } = readYaml(f.text, { offset: f.offset });
    if (error) {
      errors.push({ message: `error: error parsing ${name}: error converting YAML to JSON: yaml: ${error.message}`, line: error.line });
      continue;
    }
    for (const doc of docs) {
      const r = admit(doc, { root, file: name, namespace });
      if (r.errors) errors.push(...r.errors);
      else {
        const o = r.object;
        o.file = name;
        // A Deployment without spec.replicas leaves the number to someone else (an HPA).
        if (['Deployment', 'StatefulSet', 'ReplicaSet'].includes(o.kind) && doc.data.spec?.replicas === undefined) o.replicasOmitted = true;
        objects.push({ object: o, doc, raw: doc.data, file: name, line: doc.line });
      }
    }
  }
  return { objects, errors };
}

/** The check context for one buffer; `root` holds pack-data/schemas. */
export function makeContext({ code, step, root, workDir, main = 'app.yaml', t, logs }) {
  const files = splitFiles(code, main);
  let read = null;
  const learner = (namespace) => (read ??= readManifests(Object.fromEntries(Object.entries(files).filter(([n]) => /\.ya?ml$/.test(n))), { root, namespace }));
  const applyAll = (cluster, list) => {
    const lines = [];
    for (const { object, line } of list) {
      const r = cluster.apply(object);
      if (r.error) return { error: { message: r.error, line: line(r.path ? r.path.split('.') : ['metadata', 'namespace']) }, lines };
      lines.push(r.text);
    }
    return { lines };
  };
  const ctx = {
    code,
    step,
    at,
    display: show,
    quantity,
    files: Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.text])),
    log: (line) => logs.push(String(line)),
    /** Shows a command and what it printed, under the checks. */
    show(command, lines) {
      if (logs.length) logs.push('');
      logs.push(`$ ${command}`, ...[lines].flat());
    },
    /** A simulated cluster. `options` are cluster.mjs's (images, nodes, external, …). */
    cluster(options = {}) {
      const c = createCluster(options);
      c.kubectl = createKubectl(c);
      return c;
    },
    /** How a small Node API behaves (kubelet.mjs lists the keys): listens on 3000 after 2 s, drains on SIGTERM. */
    app: (over = {}) => ({ port: 3000, startMs: 2000, memory: '90Mi', user: 1000, sigterm: 'drain', requestMs: 40, ...over }),
    /** The next release: the learner's objects again, with one image replaced by another. */
    release(cluster, from, to) {
      let hit = false;
      for (const { object } of learner(cluster.options.namespace).objects) {
        const next = structuredClone(object);
        const template = next.kind === 'CronJob' ? next.spec.jobTemplate.spec.template : next.spec?.template;
        for (const c of template?.spec?.containers ?? []) if (c.image === from) hit = Boolean((c.image = to));
        cluster.apply(next);
      }
      if (!hit) t.fail(`The image is ${from}`, `No container uses ${from} any more. Keep the image: the checks release ${to} over it.`);
      return hit;
    },
    /** Why a pod isn't ready, in one sentence: no node, the log of its crash, the kubelet's reason, a failing probe. */
    why(cluster, pod) {
      if (!pod) return 'There is no such pod.';
      if (pod.status.unschedulable) return pod.status.unschedulable;
      for (const s of [...(pod.status.initContainers ?? []), ...pod.status.containers]) {
        const end = s.state.kind === 'terminated' ? s.state : s.last;
        if (end && end.exitCode !== 0 && !s.ready) {
          const log = (s.state.kind === 'terminated' || !s.previousLogs ? s.logs : s.previousLogs).filter((l) => l.trim());
          const said = log.find((l) => /error|required|can't|cannot/i.test(l)) ?? log[0];
          return `The container ${s.name} ended with exit code ${end.exitCode} (${end.reason})${said && end.reason !== 'OOMKilled' ? `. Its log says: ${said.trim()}` : ''}.`;
        }
        if (s.state.kind === 'waiting' && s.state.message) return `${s.state.reason}: ${s.state.message}`;
      }
      const e = cluster.kubectl.eventsOf(pod).filter((x) => x.type === 'Warning').at(-1);
      return e ? e.message : 'It is still starting.';
    },
    /** Applies the step author's own YAML; a mistake in it is a mistake in the step. */
    given(cluster, text) {
      const { objects, errors } = readManifests({ 'given.yaml': { text, offset: 0 } }, { root, namespace: cluster.options.namespace });
      if (errors.length) throw new Error(`The step's own YAML: ${sentence(errors[0])}`);
      const r = applyAll(cluster, objects);
      if (r.error) throw new Error(`The step's own YAML: ${r.error.message}`);
      return objects.map((o) => o.object);
    },
    /**
     * `kubectl apply` of the learner's files. False after red lines in kubectl's words.
     * `text` replaces the buffer (a changed image, the output of Kustomize or Helm).
     */
    apply(cluster, { text, label = 'kubectl apply accepts it', quiet = false } = {}) {
      const { objects, errors } = text === undefined
        ? learner(cluster.options.namespace)
        : readManifests({ [main]: { text, offset: 0 } }, { root, namespace: cluster.options.namespace });
      if (errors.length) {
        for (const e of errors.slice(0, 5)) t.fail(label, sentence(text === undefined ? e : { ...e, line: null }));
        return false;
      }
      if (!objects.length) return t.fail(label, 'error: no objects passed to apply. The file has no Kubernetes objects yet.');
      const r = applyAll(cluster, objects);
      if (r.error) return t.fail(label, sentence(r.error));
      if (!quiet) {
        t.pass(label);
        ctx.show('kubectl apply -f .', r.lines);
      }
      return true;
    },
    /** The learner's objects (after `apply`, or read here): `{ object, raw, line(path), file }`. */
    objects: (kind) => learner().objects.filter((o) => !kind || o.object.kind === kind),
    /** One object of a kind, or a red line saying it is missing. */
    need(kind, name) {
      const found = learner().objects.filter((o) => o.object.kind === kind);
      const one = name ? found.find((o) => o.object.metadata.name === name) : found[0];
      if (one) return one;
      t.fail(`There is a ${kind}${name ? ` named ${name}` : ''}`, found.length ? `Your ${kind} is named ${found.map((o) => o.object.metadata.name).join(', ')}${at(found[0].line(['metadata', 'name']))}.` : `Your file has no ${kind}.`);
      return null;
    },
    yaml: { read: readYaml, write: toYaml },
    readManifests: (text) => readManifests({ 'rendered.yaml': { text, offset: 0 } }, { root }),
    /** `kubectl kustomize <dir>` over the buffer's files: `{ text }` or `{ error: { message, line } }`. */
    kustomize: (dir, extra = {}) => kustomize({ ...files, ...Object.fromEntries(Object.entries(extra).map(([k, text]) => [k, { text, offset: 0 }])) }, dir, { root }),
    /** `helm template <release> <chart>`: `{ text }` or `{ error: { message, line } }`. */
    helm: (release, options = {}) => helmTemplate({ ...files, ...Object.fromEntries(Object.entries(options.files ?? {}).map(([k, text]) => [k, { text, offset: 0 }])) }, release, options),
    sentence,
    /** Imports the learner's JavaScript fresh (JavaScript steps). Null after one red line. */
    async load(names = []) {
      writeFileSync(join(workDir, LEARNER), code);
      let mod;
      try {
        mod = await import(`${pathToFileURL(join(workDir, LEARNER)).href}?v=${Date.now()}-${Math.random()}`);
      } catch (err) {
        t.fail('Your code loads', err?.name === 'SyntaxError' ? `Your code has a syntax error: ${err.message}` : `Your code threw while it loaded: ${describe(err)}`);
        return null;
      }
      const missing = names.find((n) => mod[n] === undefined);
      if (missing) {
        t.fail(`\`${missing}\` is exported`, `Keep \`export\` on \`${missing}\`: the checks import it by that name.`);
        return null;
      }
      return mod;
    },
    describe,
  };
  return ctx;
}

function describe(err) {
  if (!(err instanceof Error)) return `it threw ${show(err)}`;
  const line = /main\.mjs(?:\?v=[\d.-]+)?:(\d+)/.exec(err.stack ?? '')?.[1];
  const name = err.name && err.name !== 'Error' ? `${err.name}: ` : '';
  return `${name}${err.message}${line ? ` (your code, line ${line})` : ''}`;
}

const withTimeout = (promise, ms, message) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(message), { timeout: true })), ms);
    }),
  ]).finally(() => clearTimeout(timer));
};

export async function check({ step, code, workDir, root }) {
  const t = makeTester();
  const logs = [];
  const fmt = (args) => args.map((a) => (typeof a === 'string' ? a : show(a))).join(' ');
  for (const level of ['log', 'info', 'warn', 'error', 'debug']) console[level] = (...args) => logs.push(fmt(args));
  let crashed = null;
  process.on('unhandledRejection', (err) => (crashed ??= `A promise was rejected and nothing caught it: ${describe(err)}`));
  process.on('uncaughtException', (err) => (crashed ??= `Your code crashed: ${describe(err)}`));

  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');
  for (const [name, text] of Object.entries(step.extra ?? {})) {
    if (name.includes('..') || name.startsWith('/') || name.includes(':')) continue;
    mkdirSync(dirname(join(workDir, name)), { recursive: true });
    writeFileSync(join(workDir, name), text);
  }
  let spec;
  try {
    spec = await import(`${pathToFileURL(join(workDir, 'checks.mjs')).href}?t=${Date.now()}-${Math.random()}`);
  } catch (err) {
    return { checks: [{ id: 'checks', label: 'The step’s checks load', ok: false, message: String(err?.message ?? err) }], output: [] };
  }
  const ctx = makeContext({ code, step, root, workDir, main: spec.main, t, logs });
  try {
    await withTimeout(Promise.resolve().then(() => spec.default(ctx, t)), CHECK_TIMEOUT_MS, `The checks stopped after ${CHECK_TIMEOUT_MS / 1000} seconds.`);
  } catch (err) {
    t.fail(err?.timeout ? 'The checks finish in time' : 'The checks run', err?.timeout ? err.message : `The checks could not finish: ${describe(err)}`);
  }
  if (crashed) t.fail('Nothing crashed in the background', crashed);
  return { checks: t.results, output: logs.length ? [{ type: 'logs', lines: logs.slice(-200) }] : [] };
}
