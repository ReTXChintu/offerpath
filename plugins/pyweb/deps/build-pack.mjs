// The Python web plugin's dependency pack build step, run by
// scripts/playgrounds/build-packs.mjs inside the pack folder, with the pinned
// Node. It puts into pack-data/:
//
//   python/       a standalone CPython (python-build-standalone), cut down to
//                 what the lessons need: no Tk, IDLE, pip, tests or headers
//   site/         FastAPI, Django, SQLAlchemy and the rest: compiled parts,
//                 data files and licences, and the few .py files that Python
//                 has to find by listing a folder
//   modules.bin   every Python module of both, compiled, in one file, and
//   modules.idx   where each one starts (harness/py/boot.py imports from it:
//                 a thousand small files take 10-35 s to import on Windows,
//                 where a virus scanner reads each one; one file takes 2-4 s)
//
// Every download is pinned by sha256 in deps/lock.json (deps/lock.mjs writes
// it) and kept in .cache/playground-packs/pyweb/ for the next build.
/* eslint-disable no-console -- a build script */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const here = process.cwd();
const platform = `${process.platform}-${process.arch}`;
// build-packs.mjs runs this in .cache/playground-packs/stage/pyweb.
const repo = path.resolve(here, '..', '..', '..', '..');
const deps = path.join(repo, 'plugins', 'pyweb', 'deps');
const cache = path.join(repo, '.cache', 'playground-packs', 'pyweb');
const lock = JSON.parse(readFileSync(path.join(deps, 'lock.json'), 'utf8'));
const packData = path.join(here, 'pack-data');
const started = Date.now();

const build = lock.python.builds[platform];
if (!build) throw new Error(`No pinned Python for ${platform} in plugins/pyweb/deps/lock.json.`);

async function download({ url, sha256 }) {
  const file = path.join(cache, decodeURIComponent(url.split('/').pop()));
  const ok = () =>
    existsSync(file) &&
    createHash('sha256').update(readFileSync(file)).digest('hex') === sha256;
  if (ok()) return file;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  if (ok()) return file;
  rmSync(file, { force: true });
  throw new Error(`${url}: the sha256 is not the pinned one.`);
}

mkdirSync(cache, { recursive: true });
rmSync(packData, { recursive: true, force: true });
mkdirSync(packData, { recursive: true });

const archive = await download(build);
const wheels = [];
for (const w of lock.wheels) {
  const pick = w.builds?.[platform] ?? (w.url ? w : null);
  if (!pick) throw new Error(`No ${w.name} wheel for ${platform} in lock.json.`);
  wheels.push(await download(pick));
}
console.log(`[pyweb pack] ${wheels.length} wheels and Python ${lock.python.version}, checked`);

const TAR =
  process.platform === 'win32'
    ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
    : 'tar';
execFileSync(TAR, ['-xf', archive, '-C', packData], { stdio: 'inherit' });
// The full Python builds the pack (it has zipfile and friends either way), then is cut down.
const work = path.join(here, 'full-python');
renameSync(path.join(packData, 'python'), work);
const exe = process.platform === 'win32' ? 'python.exe' : 'bin/python3.14';
cpSync(path.join(deps, 'assemble.py'), path.join(here, 'assemble.py'));
execFileSync(
  path.join(work, exe),
  ['-I', '-S', path.join(here, 'assemble.py'), work, packData, ...wheels],
  { stdio: 'inherit', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } },
);
rmSync(path.join(here, 'assemble.py'), { force: true });
rmSync(work, { recursive: true, force: true });
writeFileSync(
  path.join(packData, 'pack.json'),
  JSON.stringify(
    {
      python: lock.python.version,
      executable: `python/${exe}`,
      packages: Object.fromEntries(lock.wheels.map((w) => [w.name, w.version])),
    },
    null,
    2,
  ) + '\n',
);
// Every stack starts from the finished pack, or the build fails (something left out was needed).
for (const stack of ['plain', 'fastapi', 'settings', 'sql', 'fulltest', 'django', 'djangotest', 'flask', 'alembic']) {
  const t = Date.now();
  const said = execFileSync(
    path.join(packData, 'python', exe),
    ['-I', '-S', '-X', 'utf8', path.join(here, 'harness', 'py', 'boot.py'), packData, stack],
    { input: '', encoding: 'utf8', env: { ...process.env, PYTHONHASHSEED: '0' } },
  );
  if (!said.includes('"ready"')) throw new Error(`The stack "${stack}" does not start.`);
  console.log(`[pyweb pack] stack ${stack} ready in ${Date.now() - t} ms`);
}
console.log(`[pyweb pack] done in ${((Date.now() - started) / 1000).toFixed(0)} s`);
