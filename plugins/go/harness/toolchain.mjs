// The Go tools of the pack (deps/build-pack.mjs), called directly: there is no
// `go` command, no GOPATH, no module cache and no build cache at check time.
//   compile   one package → an archive (types and code)
//   link      the program from its archives and the pack's standard library
//   vet       go vet's analyzers on one package
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const EXE = process.platform === 'win32' ? '.exe' : '';

export const NO_PACK =
  'The Go tools are missing from this lab’s package. Remove the lab in Learn → Plugins and install it again.';

/** The pack's Go: `{ dir, tool(name), packages: { plain, race }, version }`, or null. */
export function findGo(root) {
  const dir = join(root, 'pack-data', 'go');
  const file = join(dir, 'go.json');
  if (!existsSync(file)) return null;
  const info = JSON.parse(readFileSync(file, 'utf8'));
  return { dir, version: info.version, packages: info.packages, tool: (name) => join(dir, 'bin', name + EXE) };
}

/** What the tools and the learner's program get: no settings of this computer's own Go, no home folder. */
export function goEnv(tmp, extra = {}) {
  const env = {};
  for (const k of ['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'windir', 'LANG'])
    if (process.env[k]) env[k] = process.env[k];
  mkdirSync(tmp, { recursive: true });
  return { ...env, TEMP: tmp, TMP: tmp, TMPDIR: tmp, GOENV: 'off', GOTOOLCHAIN: 'local', GOTELEMETRY: 'off', ...extra };
}

/** Kills a process and everything it started. */
export function killTree(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  try {
    if (process.platform === 'win32')
      spawnSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
  } catch {
    /* already gone */
  }
  try {
    proc.kill('SIGKILL');
  } catch {
    /* already gone */
  }
}

/** Runs a program to its end: `{ code, stdout, stderr, timedOut }`. Output past `max` characters is dropped. */
export function run(exe, args, { cwd, env, timeoutMs = 60_000, max = 400_000 } = {}) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let proc;
    try {
      proc = spawn(exe, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      resolve({ code: null, stdout, stderr, timedOut, error: String(e?.message ?? e) });
      return;
    }
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(proc);
    }, timeoutMs);
    proc.stdout.setEncoding('utf8').on('data', (d) => {
      if (stdout.length < max) stdout += d;
    });
    proc.stderr.setEncoding('utf8').on('data', (d) => {
      if (stderr.length < max) stderr += d;
    });
    proc.on('error', (e) => {
      clearTimeout(timer);
      resolve({ code: null, stdout, stderr, timedOut, error: String(e?.message ?? e) });
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    });
  });
}

const slashes = (p) => p.replace(/\\/g, '/');

/** Where the packages of one mode are, for compile, link and vet: name → file. */
export function libraryFiles(go, mode, extra = {}) {
  const files = {};
  for (const name of go.packages[mode]) files[name] = slashes(join(go.dir, mode, `${name}.a`));
  return { ...files, ...extra };
}

export const importcfg = (files) =>
  Object.entries(files)
    .map(([name, file]) => `packagefile ${name}=${slashes(file)}\n`)
    .join('');

/** Compiles one package. `files` are relative to `cwd`; `cfg` is its importcfg file. */
export function compile(go, { cwd, env, name, files, cfg, out, race = false, flags = [], trim = '' }) {
  return run(
    go.tool('compile'),
    ['-p', name, '-importcfg', cfg, '-trimpath', `${cwd}=>${trim}`, '-pack', '-c', '2', '-lang', 'go1.27', '-dwarf=false', ...(race ? ['-race'] : []), ...flags, '-o', out, ...files],
    { cwd, env },
  );
}

export function link(go, { cwd, env, main, cfg, out, race = false }) {
  // Go's own linker does it all, also with the race detector (deps/build-pack.mjs).
  const extld = process.platform === 'win32' ? ['-extld', 'none'] : [];
  return run(
    go.tool('link'),
    ['-importcfg', cfg, '-s', '-w', '-buildmode=exe', '-linkmode=internal', ...(race ? ['-race', ...extld] : []), '-o', out, main],
    { cwd, env },
  );
}

/** go vet's findings on one package: `[{ analyzer, file, line, message }]`. */
export async function vet(go, { cwd, env, name, files, library }) {
  const config = join(cwd, 'vet.cfg');
  writeFileSync(
    config,
    JSON.stringify({
      ID: name,
      Compiler: 'gc',
      Dir: cwd,
      ImportPath: name,
      GoFiles: files.map((f) => join(cwd, f)),
      ImportMap: Object.fromEntries(Object.keys(library).map((n) => [n, n])),
      PackageFile: library,
      Standard: Object.fromEntries(go.packages.plain.map((n) => [n, true])),
      PackageVetx: {},
      VetxOnly: false,
      VetxOutput: join(cwd, 'vet.out'),
      GoVersion: 'go1.27',
      SucceedOnTypecheckFailure: true,
    }),
  );
  const r = await run(go.tool('vet'), ['-json', config], { cwd, env, timeoutMs: 20_000 });
  const found = [];
  try {
    for (const analyzers of Object.values(JSON.parse(r.stdout || '{}')))
      for (const [analyzer, list] of Object.entries(analyzers))
        for (const d of Array.isArray(list) ? list : []) {
          const m = /^(.*):(\d+):\d+$/.exec(d.posn ?? '');
          if (m) found.push({ analyzer, file: slashes(m[1]), line: Number(m[2]), message: d.message });
        }
  } catch {
    /* vet is extra: no findings */
  }
  return found;
}
