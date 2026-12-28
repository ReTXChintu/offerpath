// Starting Python (Pyodide) for the Python plugin, shared by the check
// worker (harness/worker.mjs) and the pack's build step (deps/build-pack.mjs).
//
// Pyodide is CPython 3.14 compiled to WebAssembly, from the `pyodide` npm
// package in the plugin's dependency pack: no Python install on the learner's
// computer, and it works offline. A cold start takes 5-15 s (it unpacks and
// initialises the interpreter), so the pack ships a memory snapshot of a
// Python that has already started and imported pytest and the standard
// modules the lessons use (pack-data/python.snapshot, made by build-pack.mjs).
// Loading the snapshot takes about a second. If it can't be loaded (another
// Pyodide build, a damaged file) Python starts cold instead, and copies
// pytest's files from pack-data/site-packages.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const SITE_PACKAGES = '/lib/python3.14/site-packages';
export const SNAPSHOT = 'python.snapshot';

/** Imported before the snapshot is taken, so a check never pays for them. */
export const WARM_IMPORTS = [
  'abc',
  'ast',
  'asyncio',
  'collections',
  'contextlib',
  'copy',
  'dataclasses',
  'datetime',
  'decimal',
  'enum',
  'fractions',
  'functools',
  'heapq',
  'importlib',
  'inspect',
  'io',
  'itertools',
  'json',
  'linecache',
  'math',
  'operator',
  'random',
  're',
  'reprlib',
  'statistics',
  'string',
  'textwrap',
  'time',
  'traceback',
  'types',
  'typing',
  'uuid',
  'pytest',
];

/** A small test file pytest runs once before the snapshot, so its plugins are imported too. */
export const WARM_TEST = `import pytest

@pytest.fixture
def numbers():
    return [1, 2, 3]

def test_sum(numbers):
    assert sum(numbers) == 6

@pytest.mark.parametrize("a, b", [(1, 2), (2, 3)])
def test_bigger(a, b):
    assert b > a

def test_raises():
    with pytest.raises(ValueError, match="bad"):
        raise ValueError("bad value")

def test_capsys(capsys):
    print("hi")
    assert capsys.readouterr().out == "hi\\n"

def test_monkeypatch(monkeypatch):
    import os
    monkeypatch.setenv("X_WARM", "1")
    assert os.environ["X_WARM"] == "1"

def test_tmp_path(tmp_path):
    (tmp_path / "a.txt").write_text("x")
    assert (tmp_path / "a.txt").read_text() == "x"

def test_approx():
    assert 0.1 + 0.2 == pytest.approx(0.3)

def test_fails():
    assert [1, 2] == [1, 3]
`;

/** The `pytest.main` arguments every run uses: no cache folder, no fd-level capture (Pyodide has no real fds). */
export const PYTEST_ARGS = ['-q', '-p', 'no:cacheprovider', '--capture=sys', '--color=no'];

/** `loadPyodide` from the pack (plain Node resolution from the harness folder finds it). */
const pyodideModule = () => import('pyodide');

/**
 * Pyodide's snapshot restore copies the saved memory into the module's
 * memory without growing it first, and a snapshot with pytest imported is
 * bigger than a fresh module's memory. This wraps the module factory so the
 * memory grows to fit first. (Snapshots are a private Pyodide feature: the
 * plugin pins one Pyodide version, and a failed restore falls back to a cold start.)
 */
async function growingFactory() {
  const { default: create } = await import('pyodide/pyodide.asm.mjs');
  return async (settings) => {
    const mod = await create(settings);
    const restore = mod.API.restoreSnapshot;
    mod.API.restoreSnapshot = (bytes) => {
      if (bytes.byteLength > mod.HEAP8.length) mod.growMemory(bytes.byteLength);
      return restore.call(mod.API, bytes);
    };
    return mod;
  };
}

/** Copies a folder on disk into Pyodide's in-memory file system. */
export function copyIn(py, from, to) {
  let files = 0;
  const walk = (src, dst) => {
    try {
      py.FS.mkdirTree(dst);
    } catch {
      /* already there */
    }
    for (const name of readdirSync(src)) {
      const full = join(src, name);
      if (statSync(full).isDirectory()) walk(full, `${dst}/${name}`);
      else {
        py.FS.writeFile(`${dst}/${name}`, readFileSync(full));
        files++;
      }
    }
  };
  walk(from, to);
  return files;
}

/**
 * Starts Python. `packData` is the pack's pack-data/ folder. Returns
 * `{ py, from: 'snapshot' | 'cold', ms, note? }`. Output goes to `out` and
 * `err` (one call per line); input() raises an error.
 */
export async function startPython({ packData, out, err, snapshot: useSnapshot = true }) {
  const started = Date.now();
  const { loadPyodide } = await pyodideModule();
  const io = { stdout: out, stderr: err, stdin: () => null };
  const file = join(packData, SNAPSHOT);
  let note;
  if (useSnapshot && existsSync(file)) {
    try {
      const py = await loadPyodide({
        ...io,
        _loadSnapshot: readFileSync(file),
        createPyodideModule: await growingFactory(),
      });
      return { py, from: 'snapshot', ms: Date.now() - started };
    } catch (e) {
      note = `The Python snapshot did not load (${String(e?.message ?? e).split('\n')[0]}), so Python started from scratch.`;
    }
  }
  const py = await loadPyodide(io);
  const site = join(packData, 'site-packages');
  if (existsSync(site)) copyIn(py, site, SITE_PACKAGES);
  return { py, from: 'cold', ms: Date.now() - started, ...(note ? { note } : {}) };
}
