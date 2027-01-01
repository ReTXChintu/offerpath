// The Linux plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// Every check gets its own computer: a PC in WebAssembly (vm.mjs) that wakes up
// from a saved state with a real Debian 12 running. Nothing the learner types
// runs on this computer, and the machine is thrown away afterwards.
//
// A step's checks.js is a real ES module:
//
//   export const lab = { file: '/home/dev/report.sh' };  // optional: the editor is this file;
//                                                        // without it, its lines are typed into dev's terminal
//   export async function setup(m) { await m.put('/home/dev/app.log', '…'); }   // optional: the scene
//   export default async function check(m, t) {
//     t.equal(await m.read('/home/dev/answer.txt'), '42\n', 'answer.txt has the number');
//   }
//
// `lab` may also have `mode` ('755' for a *.sh or a file in a bin folder, else '644'), `owner`
// ('dev'), `user` (who types: 'dev') and `seconds` (how long one check may
// wait on the machine's clock: 300).
//
// `t` has ok, pass, fail, info, equal, eq and verdict, as in the other Node
// plugins. `m` is the machine: put(path, text, { mode, owner }), read(path),
// exists(path), stat(path), sh(script, { user, seconds }), out(script), root-run
// by default; run(args, { user, cwd, env, stdin }) (the learner's file, shown in the output
// panel), type(lines) (more lines in the same terminal), service(name),
// http(url, { method, body, headers, timeout }), lines (what was typed: { text, out, code }), said (all
// the terminal's output), code and logs (made-up log files: logs.mjs).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';
import { zstdDecompressSync } from 'node:zlib';

import * as logs from './logs.mjs';
import { MachineTimeout, connect, startMachine } from './vm.mjs';

/** Every check starts at this moment on the machine's clock, a Friday morning. */
const NOW = '2026-11-06 09:00:00 UTC';
/** Real time one request may compute before it is stopped. */
const BUSY_MS = 30_000;

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v.length > 400 ? `${v.slice(0, 397)}...` : v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 400 ? s.slice(0, 397) + '...' : s;
};

function makeTester() {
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
    ok: (cond, label, failMessage) => add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(v?.ok ? { label, ok: true, ...(v.message ? { message: v.message } : {}) } : { label, ok: false, message: v?.message || 'The check failed.' }),
  };
}

const copy = (buf) => {
  const c = new Uint8Array(buf.length);
  c.set(buf);
  return c.buffer;
};

/** Wakes the machine from the pack's saved state. */
export async function wake(root) {
  const dir = join(root, 'pack-data', 'machine');
  const about = JSON.parse(readFileSync(join(dir, 'machine.json'), 'utf8'));
  const machine = await startMachine({
    v86: join(root, 'node_modules', 'v86', 'build', 'libv86.mjs'),
    wasm: join(root, 'node_modules', 'v86', 'build', 'v86.wasm'),
    memory_size: about.memory,
    bios: { buffer: copy(readFileSync(join(dir, 'seabios.bin'))) },
    vga_bios: { buffer: copy(readFileSync(join(dir, 'vgabios.bin'))) },
    hda: { url: join(dir, 'disk.img'), async: true, size: about.disk },
    initial_state: { buffer: copy(zstdDecompressSync(readFileSync(join(dir, 'state.zst')))) },
  });
  const link = connect(machine);
  await link.exec(`date -s '${NOW}' >/dev/null`, { seconds: 60 });
  return { machine, ...link };
}

const quote = (s) => `'${String(s).split("'").join(`'\\''`)}'`;

/** The machine as setup() and check() see it. */
function hands(link, { code, lab, output }) {
  const m = {
    code,
    logs,
    lines: [],
    said: '',
    quote,
    put: (path, text, options) => link.put(path, text, options),
    sh: (script, options) => link.exec(script, { realMs: BUSY_MS, ...options }),
    /** A command's output without its last newline; an empty string when it fails. */
    async out(script, options) {
      return (await m.sh(script, options)).out.replace(/\n$/, '');
    },
    async read(path) {
      const r = await m.sh(`[ -f ${quote(path)} ] && cat ${quote(path)}`);
      return r.code === 0 ? r.out : null;
    },
    async exists(path) {
      return (await m.sh(`[ -e ${quote(path)} ] || [ -L ${quote(path)} ]`)).code === 0;
    },
    /** { type, mode, owner, group, size, inode, links, target } or null. */
    async stat(path) {
      const r = await m.sh(`stat -c '%F|%a|%U|%G|%s|%i|%h' ${quote(path)} && readlink ${quote(path)}; true`);
      if (!r.out) return null;
      const [first, target] = r.out.split('\n');
      const [type, mode, owner, group, size, inode, links] = first.split('|');
      return { type, mode, owner, group, size: Number(size), inode: Number(inode), links: Number(links), target: target || null };
    },
    /** Runs the learner's file (lab.file) as a user would and shows it in the output panel. */
    async run(args = '', { user = 'dev', cwd, env = {}, stdin = '', seconds = 120, quiet = false } = {}) {
      const line = `${lab.run ?? lab.file} ${args}`.trim();
      const before = Object.entries(env).map(([k, v]) => `${k}=${quote(v)} `).join('');
      const r = await m.sh(`${cwd ? `cd ${quote(cwd)} && ` : ''}${before}${line} ${stdin ? `<<'LAB_STDIN'\n${stdin}\nLAB_STDIN` : ''}`, { user, seconds });
      if (!quiet)
        output.push({
          type: 'text',
          tone: 'info',
          text: `$ ${before}${line}\n${r.out}${r.err}${r.code ? `(exit code ${r.code})` : ''}`.trimEnd().slice(0, 6000),
        });
      return r;
    },
    async type(text, options) {
      const r = await link.type(text, { user: lab.user ?? 'dev', seconds: lab.seconds ?? 300, realMs: BUSY_MS, ...options });
      m.lines.push(...r.lines);
      m.said += r.lines.map((l) => l.out).join('');
      return r;
    },
    /** What systemd knows: { active, sub, result, pid, restarts, enabled, user }. */
    async service(name) {
      const r = await m.out(`systemctl show -p ActiveState,SubState,Result,MainPID,NRestarts,UnitFileState,User ${quote(name)}`);
      const v = Object.fromEntries(r.split('\n').map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
      return {
        active: v.ActiveState,
        sub: v.SubState,
        result: v.Result,
        pid: Number(v.MainPID),
        restarts: Number(v.NRestarts),
        enabled: v.UnitFileState === 'enabled',
        user: v.User,
      };
    },
    /** One request from inside the machine: { status, body, error } (status 0 when nobody answered). */
    async http(url, { method = 'GET', body, headers = {}, timeout = 10, user = 'root' } = {}) {
      const h = Object.entries(headers).map(([k, v]) => `-H ${quote(`${k}: ${v}`)}`).join(' ');
      const r = await m.sh(
        `curl -sS -m ${timeout} -X ${method} ${h} ${body === undefined ? '' : `--data-binary ${quote(body)}`} -w '\\n%{http_code}' ${quote(url)}`,
        { user },
      );
      const at = r.out.lastIndexOf('\n');
      return { status: Number(r.out.slice(at + 1)) || 0, body: r.out.slice(0, Math.max(at, 0)), error: r.err.trim() };
    },
  };
  return m;
}

/** The typed lines as the terminal showed them. */
function transcript(lines) {
  let text = '';
  let open = false;
  for (const l of lines) {
    const idle = !open && !l.out && /^\s*(#.*)?$/.test(l.text);
    if (!idle) text += `${l.prompt}${l.text}\n${l.out}${l.out && !l.out.endsWith('\n') ? '\n' : ''}`;
    open = l.code === '-';
  }
  return text.trimEnd();
}

let ready = null;

/** Before the time limit starts: the machine wakes up and the step's scene is set. */
export async function prepare({ step, code, workDir, root }) {
  if (!existsSync(join(root, 'pack-data', 'machine', 'machine.json'))) throw new Error('The lab’s machine is missing: install the lab again.');
  mkdirSync(workDir, { recursive: true });
  writeFileSync(join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');
  const spec = await import(pathToFileURL(join(workDir, 'checks.mjs')).href);
  const lab = spec.lab ?? {};
  const link = await wake(root);
  const output = [];
  const m = hands(link, { code: code.replace(/\r\n?/g, '\n'), lab, output });
  m.extra = step.extra ?? {};
  await spec.setup?.(m);
  ready = { spec, lab, m, output };
}

export async function check(job) {
  if (!ready) await prepare(job);
  const { spec, lab, m, output } = ready;
  const t = makeTester();
  const stopped = (e) =>
    e.why === 'busy'
      ? t.fail('Your commands finish in time', 'The machine was still busy after 30 seconds, so it was stopped. Look for a loop that never ends.')
      : t.fail('Your commands finish in time', 'The machine waited for an hour of its own time and nothing happened, so it was stopped.');
  try {
    if (lab.file) {
      const mode = lab.mode ?? (/\.sh$|\/s?bin\//.test(lab.file) ? '755' : '644');
      await m.put(lab.file, m.code.endsWith('\n') ? m.code : `${m.code}\n`, { mode, owner: lab.owner ?? 'dev' });
    } else {
      const r = await m.type(m.code.replace(/\s+$/, ''));
      output.push({ type: 'text', tone: 'info', text: transcript(r.lines) || '(nothing was typed)' });
      const last = r.lines.at(-1);
      if (r.end === 'timeout') {
        t.fail(
          'Every command finishes',
          `\`${last.text.trim()}\` was still running after ${Math.round((lab.seconds ?? 300) / 60)} minutes of the machine's time, so it was stopped and the lines after it were not typed. Does it wait for input, or run until you press Ctrl+C?`,
        );
      } else if (last?.code === '-') {
        t.fail('Every command is complete', 'Bash is still waiting for the rest of your last command. Look for an open quote, a missing `done` or `fi`, or the end word of a here-document.');
      }
    }
    await spec.default(m, t);
  } catch (e) {
    if (e instanceof MachineTimeout) stopped(e);
    else t.fail('The checks run', String(e?.stack ?? e).split('\n').slice(0, 3).join(' '));
  }
  if (!t.results.length) t.fail('Something was checked', 'Write your commands, one per line.');
  return { checks: t.results, output };
}
