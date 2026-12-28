// The Git plugin's check harness, run by Offerpath's Node helper in a child
// process per check (docs/learn.md, "Node plugins").
//
// The learner writes git commands, one per line (`lang: shell`). They are not
// run by a shell: harness/shell.mjs parses them and runs only git (the portable
// Git from the dependency pack, through dugite) and a few file commands, inside
// the run's own sandbox folder.
//
// A run:
//   1. makes <workDir>/sandbox/repo and an isolated Git setup: HOME and XDG in
//      the work folder, no system config, a global config file written here,
//      fixed names, emails and dates (so commit hashes are the same every run),
//      no editor, no pager, no prompts, only local repositories;
//   2. runs the step's `setup.sh` (the same language, plus `author "Name" email`)
//      to build the scenario, then the learner's lines;
//   3. runs the step's checks.js, a real ES module:
//
//        export default async function check(ctx, t) {
//          t.equal(await ctx.subject('HEAD'), 'Add login form', 'The last commit');
//        }
//
// `t` is the same tester as the other Node plugins (ok, pass, fail, info, equal,
// eq, verdict). `ctx` reads the resulting repository with git plumbing:
// git(...args), out(...args), rev(ref), subject(ref), subjects(range), body(ref),
// parents(ref), count(range), isAncestor(a, b), branch(), branches(), tags(),
// status(), clean(), files(ref), show(ref, path), read(path), exists(path),
// unmerged(), state(), stash(), type(object), before (refs after the setup),
// at(ref) (a ref's sha after the setup), commands, ran(regex), results,
// origin(...args) (git in ../origin.git), and show (a value for messages).
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { inspect, isDeepStrictEqual } from 'node:util';

import { parseScript, runProgram, Session, ShellError } from './shell.mjs';

const CHECK_TIMEOUT_MS = 15_000;
const GIT_TIMEOUT_MS = 10_000;
/** 2026-11-02 10:00 IST: the scenario's first commit; each git command adds a minute. */
const CLOCK_START = Date.UTC(2026, 10, 2, 4, 30) / 1000;
const LEARNER = { name: 'You', email: 'you@example.com' };

const show = (v) => {
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === undefined) return 'undefined';
  const s = inspect(v, { depth: 4, breakLength: Infinity, maxArrayLength: 30, maxStringLength: 200 });
  return s.length > 300 ? s.slice(0, 297) + '...' : s;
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
    ok: (cond, label, failMessage) =>
      add(cond ? { label, ok: true } : { label, ok: false, message: failMessage ?? label }),
    pass: (label, message) => add({ label, ok: true, ...(message ? { message } : {}) }),
    fail: (label, message) => add({ label, ok: false, message: message ?? label }),
    info: (label, info) => add({ label, ok: true, info: String(info) }),
    equal,
    eq: equal,
    verdict: (v, label = 'Correct') =>
      add(
        v?.ok
          ? { label, ok: true, ...(v.message ? { message: v.message } : {}) }
          : { label, ok: false, message: v?.message || 'The check failed.' },
      ),
  };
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

/** Where the pack's Git is, and the environment it needs (dugite's own setup). */
async function gitLocation(root, extraEnv) {
  const base = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'COMSPEC', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR'])
    if (process.env[k] !== undefined) base[k] = process.env[k];
  let dugite;
  try {
    dugite = await import(pathToFileURL(path.join(root, 'node_modules', 'dugite', 'build', 'lib', 'index.js')).href);
  } catch {
    dugite = await import('dugite');
  }
  const mod = dugite.setupEnvironment ? dugite : dugite.default;
  const found = mod.setupEnvironment(extraEnv, base);
  if (process.platform === 'win32') {
    // cmd\git.exe is only a launcher for <sub>\bin\git.exe: start the real one,
    // which is twice as fast to start and leaves one process to stop on a time limit.
    const gitDir = mod.resolveGitDir(extraEnv.LOCAL_GIT_DIRECTORY);
    for (const sub of ['ucrt64', 'clangarm64', 'mingw64', 'mingw32']) {
      const real = path.join(gitDir, sub, 'bin', 'git.exe');
      if (fs.existsSync(real)) {
        const key = Object.keys(found.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
        found.env[key] = `${path.join(gitDir, 'usr', 'bin')};${found.env[key] ?? ''}`;
        found.gitLocation = real;
        break;
      }
    }
  }
  return found;
}

/** The isolated Git environment of one run. */
function isolatedEnv(workDir) {
  const home = path.join(workDir, 'home');
  fs.mkdirSync(path.join(home, '.config'), { recursive: true });
  const globalConfig = path.join(home, '.gitconfig');
  fs.writeFileSync(
    globalConfig,
    [
      '[user]',
      `\tname = ${LEARNER.name}`,
      `\temail = ${LEARNER.email}`,
      '[init]',
      '\tdefaultBranch = main',
      '[core]',
      '\tautocrlf = false',
      '\tsafecrlf = false',
      '\tfilemode = false',
      '\tsymlinks = false',
      '\tpager = cat',
      '\tfsmonitor = false',
      '[color]',
      '\tui = never',
      '[pull]',
      '\trebase = false',
      '[gc]',
      '\tauto = 0',
      '[maintenance]',
      '\tauto = false',
      '[advice]',
      '\tdefaultBranchName = false',
      '',
    ].join('\n'),
  );
  return {
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: path.join(home, '.config'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: globalConfig,
    GIT_CEILING_DIRECTORIES: workDir,
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: '',
    SSH_ASKPASS: '',
    GCM_INTERACTIVE: 'never',
    GIT_EDITOR: ':',
    GIT_SEQUENCE_EDITOR: ':',
    EDITOR: ':',
    VISUAL: ':',
    GIT_PAGER: 'cat',
    PAGER: 'cat',
    GIT_ALLOW_PROTOCOL: 'file',
    GIT_OPTIONAL_LOCKS: '0',
    LANG: 'C',
    LC_ALL: 'C',
    LANGUAGE: 'C',
    NO_COLOR: '1',
  };
}

const hidePaths = (text, workDir) => {
  const fwd = workDir.split('\\').join('/');
  let s = String(text ?? '');
  const pairs = [
    [`${workDir}\\sandbox\\`, ''],
    [`${fwd}/sandbox/`, ''],
    [`${workDir}\\sandbox`, '.'],
    [`${fwd}/sandbox`, '.'],
    [workDir, '~'],
    [fwd, '~'],
  ];
  for (const [from, to] of pairs) s = s.split(from).join(to);
  return s;
};

export async function check({ step, code, workDir, root }) {
  const sandbox = path.join(workDir, 'sandbox');
  const repo = path.join(sandbox, 'repo');
  fs.mkdirSync(repo, { recursive: true });
  const env = isolatedEnv(workDir);
  let identity = { ...LEARNER };
  let clock = CLOCK_START;
  const { env: gitEnv, gitLocation: binary } = await gitLocation(root, env);

  /** Runs git with the current identity and the next minute on the clock. */
  const exec = (args, { cwd = repo, tick = true } = {}) => {
    if (tick) clock += 60;
    const date = `${clock} +0530`;
    return runProgram(binary, args, {
      cwd,
      timeoutMs: GIT_TIMEOUT_MS,
      env: {
        ...gitEnv,
        GIT_AUTHOR_NAME: identity.name,
        GIT_AUTHOR_EMAIL: identity.email,
        GIT_COMMITTER_NAME: identity.name,
        GIT_COMMITTER_EMAIL: identity.email,
        GIT_AUTHOR_DATE: date,
        GIT_COMMITTER_DATE: date,
      },
    });
  };
  const readJson = (name) => {
    const text = step.extra?.[name];
    return text ? JSON.parse(text) : null;
  };
  const test = readJson('test.json');
  const output = [];
  const t = makeTester();
  const showRun = (title, results) =>
    results.map((r) => ({
      type: 'text',
      tone: r.refused ? 'error' : 'info',
      text: hidePaths(
        `${title ? title + '\n' : ''}$ ${r.text}${r.out ? '\n' + r.out : ''}${r.code && !r.refused ? `\n(exit code ${r.code})` : ''}`,
        workDir,
      ),
    }));

  // 1. The scenario.
  const setup = step.extra?.['setup.sh'] ?? '';
  try {
    const session = new Session({
      root: sandbox,
      cwd: repo,
      exec: (args, o) => exec(args, o),
      test,
      privileged: true,
      onAuthor: (name, email) => {
        identity = { name: name ?? LEARNER.name, email: email ?? LEARNER.email };
      },
    });
    const run = await session.run(parseScript(setup));
    const broken = run.error ? run.results.at(-1) : run.results.find((r) => r.code !== 0);
    if (broken) {
      return {
        checks: [
          {
            id: 'setup',
            label: 'The step’s scenario is set up',
            ok: false,
            message: hidePaths(`Line ${broken.line} of setup.sh failed: ${broken.text}\n${broken.out}`, workDir),
          },
        ],
        output: [],
      };
    }
  } catch (e) {
    return {
      checks: [{ id: 'setup', label: 'The step’s scenario is set up', ok: false, message: String(e?.message ?? e) }],
      output: [],
    };
  }
  identity = { ...LEARNER };

  const git = async (...args) => {
    const r = await exec(args.flat(), { tick: false });
    return { code: r.code, out: r.stdout.replace(/\n$/, ''), err: r.stderr.replace(/\n$/, '') };
  };
  const repoExists = () => fs.existsSync(path.join(repo, '.git'));
  const snapshot = async () => {
    if (!repoExists()) return { refs: {}, head: null };
    const r = await git('for-each-ref', '--format=%(refname) %(objectname)');
    const refs = {};
    for (const line of r.out.split('\n').filter(Boolean)) {
      const [name, sha] = line.split(' ');
      refs[name] = sha;
    }
    return { refs, head: refs[(await git('symbolic-ref', '-q', 'HEAD')).out] ?? null };
  };
  const picture = async (title) => {
    if (!repoExists()) return { type: 'text', tone: 'info', text: `${title}\n(no repository yet)` };
    const log = await git('log', '--oneline', '--graph', '--decorate', '--all', '-n', '30');
    const status = await git('status', '--short', '--branch');
    return {
      type: 'text',
      tone: 'info',
      text: hidePaths(`${title}\n${log.out || '(no commits yet)'}\n\n$ git status --short --branch\n${status.out || status.err}`, workDir),
    };
  };
  const before = await snapshot();
  output.push(await picture('The repository before your commands ($ git log --oneline --graph --all):'));

  // 2. The learner's lines.
  let commands = [];
  let run = { results: [], stoppedAt: null, error: null };
  const session = new Session({ root: sandbox, cwd: repo, exec: (args, o) => exec(args, o), test });
  try {
    commands = parseScript(code);
    run = await session.run(commands);
  } catch (e) {
    if (!(e instanceof ShellError)) throw e;
    run = { results: [], stoppedAt: e.line ?? null, error: e.message };
    t.fail('Your lines are commands this playground runs', `Line ${e.line}: ${e.message}`);
  }
  output.push(...showRun('', run.results));
  if (run.error && run.results.length) {
    const last = run.results.at(-1);
    t.fail(
      'Your lines are commands this playground runs',
      `Line ${last.line} (\`${last.text}\`) was not run: ${hidePaths(last.out, workDir)}${commands.length > run.results.length ? ' The lines after it were not run either.' : ''}`,
    );
  }
  output.push(await picture('The repository after your commands:'));

  // 3. The checks.
  const learnerText = commands.map((c) => c.argv.join(' '));
  const ctx = {
    code,
    step,
    repo,
    sandbox,
    commands: learnerText,
    results: run.results,
    before,
    show,
    git,
    async out(...args) {
      const r = await git(...args);
      return r.code === 0 ? r.out : null;
    },
    ran: (re) => learnerText.some((line) => re.test(line)),
    at: (ref) => before.refs[ref.startsWith('refs/') ? ref : `refs/heads/${ref}`] ?? before.refs[`refs/tags/${ref}`] ?? null,
    async rev(ref) {
      const r = await git('rev-parse', '-q', '--verify', `${ref}^{commit}`);
      return r.code === 0 ? r.out : null;
    },
    async subject(ref = 'HEAD') {
      const r = await git('log', '-1', '--format=%s', ref, '--');
      return r.code === 0 ? r.out : null;
    },
    async body(ref = 'HEAD') {
      const r = await git('log', '-1', '--format=%B', ref, '--');
      return r.code === 0 ? r.out.trim() : null;
    },
    async subjects(range = 'HEAD') {
      const r = await git('log', '--format=%s', ...[range].flat(), '--');
      return r.code === 0 ? r.out.split('\n').filter(Boolean) : [];
    },
    async parents(ref = 'HEAD') {
      const r = await git('rev-list', '--parents', '-n', '1', ref, '--');
      return r.code === 0 ? r.out.split(' ').slice(1) : null;
    },
    async count(range = 'HEAD') {
      const r = await git('rev-list', '--count', ...[range].flat(), '--');
      return r.code === 0 ? Number(r.out) : 0;
    },
    async isAncestor(a, b) {
      return (await git('merge-base', '--is-ancestor', a, b)).code === 0;
    },
    async branch() {
      const r = await git('symbolic-ref', '--short', '-q', 'HEAD');
      return r.code === 0 ? r.out : null;
    },
    async branches() {
      const r = await git('for-each-ref', '--format=%(refname:short)', 'refs/heads');
      return r.out.split('\n').filter(Boolean);
    },
    async tags() {
      const r = await git('for-each-ref', '--format=%(refname:short)', 'refs/tags');
      return r.out.split('\n').filter(Boolean);
    },
    async status() {
      const r = await git('status', '--porcelain=v1', '--untracked-files=all');
      return r.out.split('\n').filter(Boolean);
    },
    async clean() {
      return (await ctx.status()).length === 0;
    },
    async files(ref = 'HEAD') {
      const r = await git('ls-tree', '-r', '--name-only', ref);
      return r.code === 0 ? r.out.split('\n').filter(Boolean) : [];
    },
    async show(ref, file) {
      const r = await git('show', `${ref}:${file}`);
      return r.code === 0 ? r.out + '\n' : null;
    },
    read(file) {
      const full = path.join(repo, file);
      return fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full, 'utf8') : null;
    },
    exists: (file) => fs.existsSync(path.join(repo, file)),
    async unmerged() {
      const r = await git('ls-files', '-u');
      return r.out.split('\n').filter(Boolean);
    },
    /** A half-done operation: merge, rebase, cherry-pick, revert or bisect, or null. */
    state() {
      const g = path.join(repo, '.git');
      if (fs.existsSync(path.join(g, 'rebase-merge')) || fs.existsSync(path.join(g, 'rebase-apply'))) return 'rebase';
      if (fs.existsSync(path.join(g, 'MERGE_HEAD'))) return 'merge';
      if (fs.existsSync(path.join(g, 'CHERRY_PICK_HEAD'))) return 'cherry-pick';
      if (fs.existsSync(path.join(g, 'REVERT_HEAD'))) return 'revert';
      if (fs.existsSync(path.join(g, 'BISECT_START'))) return 'bisect';
      return null;
    },
    async stash() {
      const r = await git('stash', 'list', '--format=%gs');
      return r.out.split('\n').filter(Boolean);
    },
    async type(object) {
      const r = await git('cat-file', '-t', object);
      return r.code === 0 ? r.out : null;
    },
    async origin(...args) {
      const r = await exec(args.flat(), { cwd: path.join(sandbox, 'origin.git'), tick: false });
      return { code: r.code, out: r.stdout.replace(/\n$/, ''), err: r.stderr.replace(/\n$/, '') };
    },
  };

  if (!run.error) {
    writeChecks(workDir, step);
    let spec;
    try {
      spec = await import(pathToFileURL(path.join(workDir, 'checks.mjs')).href);
    } catch (err) {
      return {
        checks: [{ id: 'checks', label: 'The step’s checks load', ok: false, message: String(err?.message ?? err) }],
        output,
      };
    }
    try {
      await withTimeout(
        Promise.resolve().then(() => spec.default(ctx, t)),
        CHECK_TIMEOUT_MS,
        `The checks did not finish in ${CHECK_TIMEOUT_MS / 1000} seconds.`,
      );
    } catch (err) {
      t.fail(err?.timeout ? 'The checks finish in time' : 'The checks run', hidePaths(String(err?.message ?? err), workDir));
    }
  }
  if (!t.results.length) t.fail('Your commands change the repository', 'Nothing was checked: write your git commands, one per line.');
  return { checks: t.results, output };
}

function writeChecks(workDir, step) {
  fs.writeFileSync(path.join(workDir, 'checks.mjs'), step.checks ?? 'export default () => {};');
}
