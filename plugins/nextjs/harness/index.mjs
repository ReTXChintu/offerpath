// The Next.js plugin's check harness, run by Offerpath's Node helper in a
// child process per check (docs/learn.md, "Node plugins").
//
// The learner's project is a real Next.js 16 app in <plugin root>/workspace/,
// kept running by harness/services.mjs (`next dev`). A check:
//   1. splits the editor's buffer into files (each after a line
//      `// ==== file: <path in the workspace> ====`, see workspace.mjs);
//   2. puts the project's source back to the template, except the files in
//      the buffer, so an earlier attempt or another step's edit never leaks
//      into this one (see syncWorkspace: `next dev` turns one broken file
//      into an error on every page);
//   3. writes the buffer's files, then waits until the dev server has seen
//      them (it rewrites app/offerpath-sync/route.ts and polls it);
//   4. runs the step's checks.js against the dev server and the files.
//
// checks.js is a real ES module run here, with the same shape as the other
// Node plugins' script checks:
//
//   export default async function check(ctx, t) {
//     const r = await ctx.get('/exercises/01-routing/about');
//     if (ctx.down(r)) return;
//     t.ok(r.status === 200, 'The page answers 200', `Got ${r.status}.`);
//   }
//
// ctx: base, cache (the cache-lab URL, for steps with cache-lab files),
// files (path → the buffer's text), step, get(path, { cookie, headers,
// server }), postJson(path, body), postForm(path, fields, { server, cookie })
// (submits a page's form like a browser without JavaScript), testid(html,
// id), items(html, id) (the <li> texts in that list), loc(response), uid(), code(text) (comments removed), file(path) (the
// buffer's file, else the workspace's), has(path, rules) (regex rules on a
// file's code), down(response). t: ok, pass, fail, info, equal / eq, verdict.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import {
  BufferError,
  SYNC_PATH,
  applyOps,
  nonce,
  planWorkspace,
  splitFiles,
  syncPage,
  writeIfChanged,
} from './workspace.mjs';

const REQUEST_TIMEOUT_MS = 60_000;
const SYNC_LIMIT_MS = 30_000;

const show = (v) =>
  typeof v === 'string'
    ? JSON.stringify(v)
    : inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 20, maxStringLength: 200 });

/** The tester: the same methods as the other Node plugins' harnesses. */
export function makeTester() {
  const results = [];
  const add = (r) => {
    results.push({ id: `check-${results.length + 1}`, ...r });
    return r.ok;
  };
  const equal = (actual, expected, label, failMessage) =>
    isDeepStrictEqual(actual, expected)
      ? add({ label, ok: true })
      : add({
          label,
          ok: false,
          expected: show(expected),
          got: show(actual),
          message: failMessage ?? `Expected ${show(expected)}, got ${show(actual)}.`,
        });
  return {
    results,
    ok: (cond, label, failMessage) =>
      add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info }),
    equal,
    eq: equal,
    verdict: (v, label) =>
      add(
        v && v.ok
          ? { label: label ?? 'Correct', ok: true, ...(v.message ? { message: v.message } : {}) }
          : { label: label ?? 'Correct', ok: false, message: (v && v.message) || 'The check failed.' },
      ),
  };
}

/** HTML as text the checks can match: React's comment separators and common entities undone. */
export function clean(html) {
  return html
    .replace(/<!-- -->/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}
const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

/** Comments removed, so TODO text in a comment never counts as code. */
export function codeOnly(src) {
  if (src == null) return null;
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'`])\/\/[^\n]*/g, '$1');
}

/** Text inside the element with data-testid="id", tags removed. */
export function testid(html, id) {
  const re = new RegExp(`data-testid="${id}"[^>]*>([\\s\\S]*?)</(p|span|strong|ul|div|section|h1|h2)>`);
  const m = re.exec(html);
  if (!m) return null;
  return m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The texts of the <li> items inside the element with data-testid="id" (null when there is no such element). */
export function items(html, id) {
  const m = new RegExp(`data-testid="${id}"[^>]*>([\\s\\S]*?)</(ul|ol)>`).exec(html);
  if (!m) return null;
  return [...m[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((x) =>
    x[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
  );
}

/** The services' control port: the dev servers and their output. */
async function control(services, path, body = {}, timeoutMs = 200_000) {
  const res = await fetch(`http://127.0.0.1:${services.control.port}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-offerpath-token': services.control.token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`The Next.js helper answered ${res.status}.`);
  return res.json();
}

/**
 * Rewrites the sync page and waits until the dev server serves the new
 * value: by then it has seen the files written before it. A build error in
 * the learner's files makes every page answer 500 (the sync page too), so a
 * steady 500 after a short grace counts as seen as well.
 */
async function sync(workspace, appDir, url) {
  const value = nonce();
  // An older version of this harness wrote a route handler there; a folder can't have both.
  rmSync(join(workspace, appDir, SYNC_PATH, 'route.ts'), { force: true });
  writeIfChanged(join(workspace, appDir, SYNC_PATH, 'page.tsx'), syncPage(value));
  const started = Date.now();
  let errors = 0;
  while (Date.now() - started < SYNC_LIMIT_MS) {
    try {
      const res = await fetch(`${url}/${SYNC_PATH}`, { signal: AbortSignal.timeout(20_000) });
      const text = await res.text();
      if (text.includes(value)) return true;
      errors = res.status >= 500 ? errors + 1 : 0;
      if (errors >= 4 && Date.now() - started > 1500) return true;
    } catch {
      /* compiling */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

const one = (id, label, message) => ({
  checks: [{ id, label, ok: false, message }],
  output: [{ type: 'text', tone: 'error', text: message }],
});

/** Dev server lines worth showing: errors and warnings, not the request log; a repeated error once. */
export function interesting(lines, hide) {
  const kept = lines
    .map((l) => hide(l.replace(/\x1b\[[0-9;]*m/g, '')).replace(/(\.\/)?\bworkspace\//g, ''))
    .filter((l) => !/^\s*(GET|POST|HEAD|PUT|PATCH|DELETE) \/.* in \d/.test(l))
    .filter((l) => !/^\s*(✓|○|▲|- (Local|Network|Environments|Experiments):|\[offerpath\])/.test(l))
    .filter((l) => !/offerpath-sync/.test(l));
  const blocks = [];
  for (const l of kept) {
    if (/^\s*⨯/.test(l) || !blocks.length) blocks.push([l]);
    else blocks[blocks.length - 1].push(l);
  }
  const seen = new Set();
  return blocks
    .filter((b) => {
      const key = b.join('\n');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .flat()
    .slice(-60);
}

/** The first build error in the dev server's output ("file, line N: message"), or null. */
export function buildError(lines) {
  for (let i = 0; i < lines.length; i++) {
    const at = /^\s*⨯ (\S+\.(?:tsx?|jsx?|mjs|css)):(\d+):\d+/.exec(lines[i]);
    if (!at) continue;
    const msg = lines.slice(i + 1, i + 4).find((l) => /^\s*(Error|SyntaxError|TypeError):|^\s*\S.*(failed|Expected|Unexpected|not found|must be)/i.test(l));
    return `${at[1]}, line ${at[2]}: ${(msg ?? 'the file does not compile').trim().replace(/^Error:\s*/, '')}`;
  }
  return null;
}

/** Runs the step's checks against the learner's files and the dev server. */
export async function check({ step, code, content, services, workDir }) {
  if (!services?.control || !services.workspace)
    return one('server', 'The Next.js dev server runs', 'The Next.js dev server is not running. Press Check again.');
  const workspace = services.workspace;
  const template = join(content, 'project');
  const hide = (text) => {
    let s = String(text ?? '');
    for (const base of [workspace, content, workDir]) {
      if (!base) continue;
      const fwd = base.split('\\').join('/');
      for (const p of [`file:///${fwd}/`, `file://${fwd}/`, `${base}\\`, `${fwd}/`, base, fwd]) s = s.split(p).join('');
    }
    return s;
  };

  let files;
  try {
    files = splitFiles(code);
  } catch (e) {
    if (e instanceof BufferError) return one('files', 'Your files are in the editor', e.message);
    throw e;
  }
  let solutionPaths = [];
  try {
    solutionPaths = splitFiles(step.solution ?? '').map((f) => f.path);
  } catch {
    /* a step without a multi-file solution */
  }
  const paths = [...files.map((f) => f.path), ...solutionPaths];
  const usesCacheLab = paths.some((p) => p.startsWith('cache-lab/'));

  // The dev servers: running (restarted if one died), and where their output stands.
  const main = await control(services, '/ensure', { app: 'main' });
  if (!main.ok) return one('server', 'The Next.js dev server runs', hide(main.message));
  let cacheLab = null;
  if (usesCacheLab) {
    cacheLab = await control(services, '/ensure', { app: 'cache-lab' });
    if (!cacheLab.ok) return one('server', 'The cache-lab dev server runs', hide(cacheLab.message));
  }

  // The project back to the template plus the buffer's files. A changed
  // proxy.ts goes first, on its own: route handlers changed in the same
  // moment can stay stale in the dev server.
  const ops = planWorkspace({ template, workspace, files });
  const proxyOps = ops.filter((o) => o.path === 'proxy.ts');
  let synced = true;
  if (proxyOps.length) {
    applyOps(workspace, proxyOps);
    synced = await sync(workspace, 'app', main.url);
  }
  applyOps(workspace, ops.filter((o) => o.path !== 'proxy.ts'));
  synced = (await sync(workspace, 'app', main.url)) && synced;
  const cacheSynced = cacheLab ? await sync(workspace, 'cache-lab/app', cacheLab.url) : true;

  const t = makeTester();
  const opened = [];
  const fileMap = Object.fromEntries(files.map((f) => [f.path, f.text]));
  const readWorkspace = (rel) => {
    try {
      return readFileSync(join(workspace, rel), 'utf8');
    } catch {
      return null;
    }
  };

  async function get(urlPath, { cookie, headers = {}, server = main.url } = {}) {
    const h = { ...headers };
    if (cookie) h.cookie = cookie;
    if (!opened.includes(server + urlPath)) opened.push(server + urlPath);
    try {
      const res = await fetch(server + urlPath, {
        redirect: 'manual',
        headers: h,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      return { status: res.status, headers: res.headers, text, html: clean(text) };
    } catch (e) {
      return { status: 0, headers: new Headers(), text: '', html: '', error: String(e?.cause?.code ?? e?.message ?? e) };
    }
  }

  async function postJson(urlPath, body, { method = 'POST', server = main.url } = {}) {
    try {
      const res = await fetch(server + urlPath, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
        /* not JSON */
      }
      return { status: res.status, headers: res.headers, json, text };
    } catch (e) {
      return { status: 0, headers: new Headers(), json: null, text: '', error: String(e?.cause?.code ?? e?.message ?? e) };
    }
  }

  /** Submits a form on a page like a browser WITHOUT JavaScript; the hidden Server Action fields are copied. */
  async function postForm(urlPath, fields, { server = main.url, cookie } = {}) {
    const page = await get(urlPath, { server, cookie });
    const empty = { status: 0, text: '', html: '', headers: new Headers() };
    if (page.status === 0) return { ...empty, error: page.error };
    const forms = [...page.text.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/g)].map((m) => m[1]);
    const firstField = Object.keys(fields)[0];
    const form = firstField ? forms.find((f) => f.includes(`name="${firstField}"`)) : forms[0];
    if (!form) return { ...empty, error: 'no-form' };
    const fd = new FormData();
    let hasAction = false;
    for (const m of form.matchAll(/<input\b([^>]*)\/?>/g)) {
      const attrs = m[1];
      if (!/type="hidden"/.test(attrs)) continue;
      const name = decode(/name="([^"]*)"/.exec(attrs)?.[1] ?? '');
      const value = decode(/value="([^"]*)"/.exec(attrs)?.[1] ?? '');
      if (name.startsWith('$ACTION')) hasAction = true;
      fd.append(name, value);
    }
    if (!hasAction) return { ...empty, error: 'no-action' };
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    try {
      const h = { origin: server };
      if (cookie) h.cookie = cookie;
      const res = await fetch(server + urlPath, {
        method: 'POST',
        body: fd,
        headers: h,
        redirect: 'manual',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await res.text();
      return { status: res.status, headers: res.headers, text, html: clean(text) };
    } catch (e) {
      return { ...empty, error: String(e?.cause?.code ?? e?.message ?? e) };
    }
  }

  const ctx = {
    base: main.url,
    cache: cacheLab?.url ?? null,
    files: fileMap,
    step,
    get,
    postJson,
    postForm,
    testid,
    items,
    clean,
    code: codeOnly,
    loc: (r) => r.headers?.get('location') ?? '',
    uid: () => Math.random().toString(36).slice(2, 7),
    /** The buffer's file, else the workspace's (template files), or null. */
    file: (rel) => fileMap[rel] ?? readWorkspace(rel),
    /** Regex rules on a file's code (comments removed): `[regex, label, message, mustNotMatch?]`. */
    has(rel, rules) {
      const raw = ctx.file(rel);
      if (raw == null) {
        t.fail(`${rel} is in the editor`, `The file ${rel} is missing. Add it after a line // ==== file: ${rel} ====.`);
        return null;
      }
      const src = codeOnly(raw);
      for (const [re, label, msg, negate] of rules) {
        const hit = re.test(src);
        t.ok(negate ? !hit : hit, label, msg);
      }
      return src;
    },
    /** A red line when the dev server didn't answer at all; true then. */
    down(r, server = main.url) {
      if (r.status !== 0) return false;
      t.fail('The dev server answers', `Could not reach the dev server at ${server} (${r.error}). Press Check again; it restarts by itself.`);
      return true;
    },
  };

  let crashed = null;
  const onError = (e) => {
    crashed ??= hide(String(e?.stack ?? e?.message ?? e).split('\n').slice(0, 3).join('\n'));
  };
  process.on('unhandledRejection', onError);
  process.on('uncaughtException', onError);

  mkdirSync(workDir, { recursive: true });
  const checksFile = join(workDir, 'checks.mjs');
  writeFileSync(checksFile, step.checks ?? 'export default () => {};\n');
  try {
    const mod = await import(pathToFileURL(checksFile).href);
    await mod.default(ctx, t);
  } catch (e) {
    t.fail('The checks finish', `The checks stopped: ${hide(e?.message ?? e)}`);
  }
  if (crashed) t.fail('Nothing crashed', crashed);

  const output = [];
  if (!synced || !cacheSynced)
    output.push({
      type: 'text',
      tone: 'info',
      text: 'The dev server took long to pick up your files; if a check looks wrong, press Check again.',
    });
  const pages = opened.filter((u) => !u.includes(SYNC_PATH)).slice(0, 6);
  if (pages.length) output.push({ type: 'text', tone: 'info', text: `Pages the checks opened:\n${pages.join('\n')}` });
  let checks = t.results;
  if (checks.some((r) => !r.ok)) {
    const logs = [];
    for (const [app, info] of [['main', main], ['cache-lab', cacheLab]]) {
      if (!info) continue;
      try {
        const { lines } = await control(services, '/log', { app, since: info.cursor }, 5000);
        logs.push(...interesting(lines, hide));
      } catch {
        /* no output then */
      }
    }
    if (logs.length) output.push({ type: 'logs', lines: logs });
    // A build error turns every page into a 500: say so first, with the file and line.
    const error = buildError(logs);
    if (error) checks = [{ id: 'build', label: 'Your code compiles', ok: false, message: error }, ...checks];
  }
  return { checks, output };
}
