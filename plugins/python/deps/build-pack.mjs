// The Python plugin's dependency pack build step, run by
// scripts/playgrounds/build-packs.mjs inside the pack folder after `npm ci`
// (which installed the pinned `pyodide`), with the pinned Node.
//
// 1. Downloads pytest and its pure-Python dependencies as wheels from PyPI,
//    each checked against its pinned sha256, and unpacks them (with Python's
//    own zipfile, inside Pyodide, so it works the same on every OS) into
//    pack-data/site-packages/.
// 2. Starts Python with those files, imports the standard modules the lessons
//    use and pytest, runs pytest once on a small test file (so its plugins are
//    imported too), and saves a memory snapshot: pack-data/python.snapshot.
//    A check loads it in about a second instead of a 5-15 s cold start.
// 3. Writes pack-data/python.json (versions and the snapshot's size).
/* eslint-disable no-console -- a build script */
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  PYTEST_ARGS,
  SITE_PACKAGES,
  SNAPSHOT,
  WARM_IMPORTS,
  WARM_TEST,
} from './harness/boot.mjs';

/** pytest 9.2 and what it needs on Python 3.14 (no colorama, exceptiongroup or tomli there). */
const WHEELS = [
  {
    url: 'https://files.pythonhosted.org/packages/51/39/1f5d8c8877a0fa327db959c19341d4be61660de1ab6b7391f9eb805bcd67/pytest-9.2.0-py3-none-any.whl',
    sha256: '07acdcf88ec174f907dc01af70bf52d49b014bbab03faeeade31c96b18c2e588',
  },
  {
    url: 'https://files.pythonhosted.org/packages/40/9e/2b38731e0fc536806f16490e1a12d7f0dc2a1235aa8cc07bcc75416a7daa/pluggy-1.7.0-py3-none-any.whl',
    sha256: '7dd7b0d8832ba3cb632c306926ded123429211b83641b35dc5c41ad2d34f9bec',
  },
  {
    url: 'https://files.pythonhosted.org/packages/56/43/4ca9e49d27a1fcf6bece6f6aec0ea46bb9112489b93d4b688fb415457bdb/iniconfig-2.3.1-py3-none-any.whl',
    sha256: '9121e2c1fdb355232495be3194c8dfe87ccc2d5dee45947b78e68f499790d7a7',
  },
  {
    url: 'https://files.pythonhosted.org/packages/ba/7b/5504f91c9c2733f693d7759e50ede5d27119d4da7e5836c46d3b5ff81d56/packaging-26.4-py3-none-any.whl',
    sha256: '81383611a09c1bc0b08b76e0fd5829d7c6824c65b27a6aee339da133f4233ea2',
  },
  {
    url: 'https://files.pythonhosted.org/packages/1e/69/7571ad1e4f4bc84a53d917d18e4cf0b75c2c71b2ee5baeb44637a91c47f6/pygments-2.21.1-py3-none-any.whl',
    sha256: '25abec17e464ad42ce80606a0f2f9d9097c59868e168ec41f28620c1d74f15e6',
  },
];

const packData = join(process.cwd(), 'pack-data');
const site = join(packData, 'site-packages');
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });

const started = Date.now();
const { loadPyodide, version: pyodideVersion } = await import('pyodide');
const lines = [];
const py = await loadPyodide({
  _makeSnapshot: true,
  stdout: (s) => lines.push(s),
  stderr: (s) => lines.push(s),
  stdin: () => null,
});
console.log(`[python pack] Pyodide ${pyodideVersion} started in ${Date.now() - started} ms`);

// 1. The wheels, checked, into Pyodide's site-packages.
py.FS.mkdirTree('/tmp/wheels');
for (const { url, sha256 } of WHEELS) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const sum = createHash('sha256').update(bytes).digest('hex');
  if (sum !== sha256) throw new Error(`${url}: sha256 ${sum}, expected ${sha256}`);
  py.FS.writeFile(`/tmp/wheels/${url.split('/').pop()}`, bytes);
}
py.runPython(`
import os, zipfile
for name in sorted(os.listdir('/tmp/wheels')):
    with zipfile.ZipFile('/tmp/wheels/' + name) as z:
        z.extractall('${SITE_PACKAGES}')
    os.remove('/tmp/wheels/' + name)
os.rmdir('/tmp/wheels')
`);

// The same files on disk, for a cold start when the snapshot can't be used.
let copied = 0;
const copyOut = (from, to) => {
  mkdirSync(to, { recursive: true });
  for (const name of py.FS.readdir(from)) {
    if (name === '.' || name === '..' || name === '__pycache__') continue;
    const src = `${from}/${name}`;
    if (py.FS.isDir(py.FS.stat(src).mode)) copyOut(src, join(to, name));
    else {
      mkdirSync(dirname(join(to, name)), { recursive: true });
      writeFileSync(join(to, name), py.FS.readFile(src));
      copied++;
    }
  }
};
copyOut(SITE_PACKAGES, site);

// 2. Warm up, then snapshot.
py.FS.mkdirTree('/tmp/warm');
py.FS.writeFile('/tmp/warm/test_warm.py', WARM_TEST);
const warm = py.runPython(`
import sys, os
_path, _cwd = list(sys.path), os.getcwd()
${WARM_IMPORTS.map((m) => `import ${m}`).join('\n')}
os.chdir('/tmp/warm')
_code = int(pytest.main(${JSON.stringify([...PYTEST_ARGS, 'test_warm.py'])}))
os.chdir(_cwd)
sys.path[:] = _path
sys.modules.pop('test_warm', None)
import shutil
shutil.rmtree('/tmp/warm', ignore_errors=True)
del shutil, _path, _cwd
_code
`);
// One test fails on purpose (pytest's failure report is warmed too): exit code 1.
if (warm !== 1) {
  console.log(lines.join('\n'));
  throw new Error(`pytest's warm-up run ended with exit code ${warm}, expected 1 (one test fails on purpose).`);
}
const pythonVersion = py.runPython('import sys; sys.version.split()[0]');
const snapshot = py.makeMemorySnapshot();
writeFileSync(join(packData, SNAPSHOT), snapshot);
writeFileSync(
  join(packData, 'python.json'),
  JSON.stringify(
    {
      pyodide: pyodideVersion,
      python: pythonVersion,
      snapshotBytes: snapshot.byteLength,
      wheels: WHEELS.map((w) => w.url.split('/').pop()),
    },
    null,
    2,
  ) + '\n',
);
console.log(
  `[python pack] Python ${pythonVersion}, ${copied} files in site-packages, snapshot ${(snapshot.byteLength / 1e6).toFixed(1)} MB, in ${((Date.now() - started) / 1000).toFixed(0)} s`,
);
// Pyodide keeps the event loop alive.
process.exit(0);

