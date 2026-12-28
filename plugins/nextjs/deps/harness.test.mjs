// Tests for the Next.js plugin's harness: the multi-file buffer, the
// workspace copy and sync, and the `next dev` lifecycle with the real pack,
// as the desktop runs it:
//
//   node scripts/playgrounds/build-packs.mjs nextjs --install
//   node --test plugins/nextjs/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.) The
// lifecycle tests use the plugin's own workspace (plugins/nextjs/workspace/,
// ignored by git), like `pnpm plugins:verify`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { buildError, interesting } from '../harness/index.mjs';
import { DevServer, createSupervisor, freePort } from '../harness/services.mjs';
import {
  BufferError,
  copyMissing,
  ensureWorkspace,
  planWorkspace,
  splitFiles,
  sunsetPng,
  syncWorkspace,
} from '../harness/workspace.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');

/** The pinned Node build-packs.mjs downloaded, else this one. */
function pinnedNode() {
  const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
  const build = pin.builds[`${process.platform}-${process.arch}`];
  const bin =
    build &&
    join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${process.platform}-${process.arch}`, build.binary);
  return bin && existsSync(bin) ? bin : process.execPath;
}

/** Whether a process is still running. */
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** The processes a process started (Windows: through CIM; elsewhere: ps). */
function childPids(pid) {
  try {
    const out =
      process.platform === 'win32'
        ? execFileSync(
            'powershell',
            ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter "ParentProcessId=${pid}").ProcessId`],
            { encoding: 'utf8', windowsHide: true },
          )
        : execFileSync('ps', ['-o', 'pid=', '--ppid', String(pid)], { encoding: 'utf8' });
    return out.split(/\s+/).filter(Boolean).map(Number);
  } catch {
    return [];
  }
}

const refused = async (url) => {
  try {
    await fetch(url, { signal: AbortSignal.timeout(3000) });
    return false;
  } catch {
    return true;
  }
};

describe('the multi-file buffer', () => {
  it('splits files after their marker lines', { timeout: 5000 }, () => {
    const files = splitFiles(
      '// ==== file: app/a/page.tsx ====\r\nexport default 1;\r\n\r\n// ==== file: ./lib/b.ts ====\nexport const b = 2;\n\n\n',
    );
    assert.deepEqual(files, [
      { path: 'app/a/page.tsx', text: 'export default 1;\n' },
      { path: 'lib/b.ts', text: 'export const b = 2;\n' },
    ]);
  });

  it('keeps an empty file, and a one-file buffer still names its path', { timeout: 5000 }, () => {
    assert.deepEqual(splitFiles('// ==== file: app/x/page.tsx ====\n'), [{ path: 'app/x/page.tsx', text: '' }]);
  });

  it('refuses buffers it cannot place', { timeout: 5000 }, () => {
    const bad = [
      ['export default 1;', /no file marker/],
      ['const x = 1;\n// ==== file: a.ts ====\n', /before the first/],
      ['// ==== file: ../outside.ts ====\n', /outside the project/],
      ['// ==== file: C:/Windows/x.ts ====\n', /not a path inside/],
      ['// ==== file: /etc/x.ts ====\n', /not a path inside/],
      ['// ==== file: node_modules/next/x.js ====\n', /npm owns/],
      ['// ==== file: .next/x.js ====\n', /npm owns/],
      ['// ==== file: app/run.exe ====\n', /not a source file/],
      ['// ==== file: a.ts ====\n1\n// ==== file: a.ts ====\n2\n', /appears twice/],
    ];
    for (const [buffer, message] of bad) assert.throws(() => splitFiles(buffer), (e) => e instanceof BufferError && message.test(e.message), buffer);
  });
});

describe('the dev server output', () => {
  const sample = [
    '\x1b[31m⨯ ./workspace/app/exercises/02-layouts/layout.tsx:17:4\x1b[0m',
    "Error: Expected ',', got ';'",
    '> 17 |   );',
    'Parsing ecmascript source code failed',
    ' GET /exercises/02-layouts 500 in 20ms (next.js: 5ms, application-code: 15ms)',
    '\x1b[31m⨯ ./workspace/app/exercises/02-layouts/layout.tsx:17:4\x1b[0m',
    "Error: Expected ',', got ';'",
    '> 17 |   );',
    'Parsing ecmascript source code failed',
    ' GET /offerpath-sync 500 in 3ms',
  ];

  it('keeps one copy of each error, without colours, paths or the request log', { timeout: 5000 }, () => {
    const lines = interesting(sample, (s) => s);
    assert.deepEqual(lines, [
      '⨯ app/exercises/02-layouts/layout.tsx:17:4',
      "Error: Expected ',', got ';'",
      '> 17 |   );',
      'Parsing ecmascript source code failed',
    ]);
    assert.equal(buildError(lines), "app/exercises/02-layouts/layout.tsx, line 17: Expected ',', got ';'");
    assert.equal(buildError(['⨯ Error: Boom!', '    at BoomPage']), null, 'a runtime error is not a build error');
  });
});

describe('the workspace', () => {
  let dir;
  before(() => {
    dir = mkdtempSync(join(tmpdir(), 'nextjs-ws-'));
  });
  after(() => rmSync(dir, { recursive: true, force: true }));

  const put = (base, rel, text) => {
    mkdirSync(dirname(join(base, rel)), { recursive: true });
    writeFileSync(join(base, rel), text);
  };

  it('copies only missing template files and never overwrites the learner\'s', { timeout: 5000 }, () => {
    const template = join(dir, 't1');
    const workspace = join(dir, 'w1');
    put(template, 'app/page.tsx', 'template page');
    put(template, 'lib/data.ts', 'template data');
    put(workspace, 'app/page.tsx', 'my page');
    assert.deepEqual(copyMissing(template, workspace), ['lib/data.ts']);
    assert.equal(readFileSync(join(workspace, 'app/page.tsx'), 'utf8'), 'my page');
    assert.equal(readFileSync(join(workspace, 'lib/data.ts'), 'utf8'), 'template data');
  });

  it('adds the demo env file and lesson 21\'s picture once', { timeout: 10000 }, () => {
    const template = join(dir, 't2');
    const workspace = join(dir, 'w2');
    put(template, 'app/page.tsx', 'x');
    ensureWorkspace({ root, template, workspace });
    assert.match(readFileSync(join(workspace, '.env.development'), 'utf8'), /NEXT_PUBLIC_APP_NAME=Next Playground/);
    const png = readFileSync(join(workspace, 'app/exercises/21-image-font/hero.png'));
    assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47]);
    assert.equal(png.readUInt32BE(16), 640);
    assert.equal(png.readUInt32BE(20), 360);
    writeFileSync(join(workspace, '.env.development'), 'MINE=1\n');
    ensureWorkspace({ root, template, workspace });
    assert.equal(readFileSync(join(workspace, '.env.development'), 'utf8'), 'MINE=1\n');
    assert.ok(sunsetPng().length < 60_000);
  });

  it('syncs the source to the template plus the step\'s files', { timeout: 5000 }, () => {
    const template = join(dir, 't3');
    const workspace = join(dir, 'w3');
    put(template, 'app/exercises/01-a/page.tsx', 'starter a');
    put(template, 'app/exercises/02-b/page.tsx', 'starter b');
    put(template, 'proxy.ts', 'template proxy');
    put(template, 'next.config.ts', 'config');
    copyMissing(template, workspace);
    // Earlier attempts: a file in a wrong place, another step's broken edit, a changed proxy.
    put(workspace, 'app/exercises/01-a/about.tsx', 'wrong place');
    put(workspace, 'app/exercises/02-b/page.tsx', 'broken {');
    put(workspace, 'proxy.ts', 'other step proxy');
    put(workspace, 'next.config.ts', 'learner config');
    put(workspace, 'app/mine/page.tsx', 'the learner\'s own page');
    put(workspace, 'app/exercises/21-image-font/hero.png', 'png');
    const files = [
      { path: 'app/exercises/01-a/page.tsx', text: 'my a' },
      { path: 'app/exercises/01-a/about/page.tsx', text: 'about' },
    ];
    const ops = planWorkspace({ template, workspace, files });
    assert.ok(ops.some((o) => o.path === 'proxy.ts' && o.text === 'template proxy'));
    const changed = syncWorkspace({ template, workspace, files });
    assert.deepEqual(changed.sort(), [
      'app/exercises/01-a/about.tsx',
      'app/exercises/01-a/about/page.tsx',
      'app/exercises/01-a/page.tsx',
      'app/exercises/02-b/page.tsx',
      'proxy.ts',
    ]);
    const read = (rel) => (existsSync(join(workspace, rel)) ? readFileSync(join(workspace, rel), 'utf8') : null);
    assert.equal(read('app/exercises/01-a/page.tsx'), 'my a');
    assert.equal(read('app/exercises/01-a/about/page.tsx'), 'about');
    assert.equal(read('app/exercises/01-a/about.tsx'), null);
    assert.equal(read('app/exercises/02-b/page.tsx'), 'starter b');
    assert.equal(read('proxy.ts'), 'template proxy');
    assert.equal(read('next.config.ts'), 'learner config', 'configs are never restored (a change restarts next dev)');
    assert.equal(read('app/mine/page.tsx'), 'the learner\'s own page');
    assert.equal(read('app/exercises/21-image-font/hero.png'), 'png');
    assert.deepEqual(syncWorkspace({ template, workspace, files }), [], 'a second sync changes nothing');
  });
});

describe('next dev', { timeout: 600_000 }, () => {
  before(() => {
    assert.ok(
      existsSync(join(root, 'node_modules', 'next', 'dist', 'bin', 'next')),
      'Build the pack first: node scripts/playgrounds/build-packs.mjs nextjs --install',
    );
  });

  it('picks a free port outside 4000-5050', { timeout: 10_000 }, async () => {
    for (let i = 0; i < 5; i++) {
      const port = await freePort();
      assert.ok(port > 0 && (port < 4000 || port > 5050), String(port));
    }
  });

  it('starts, answers, stops with its whole tree, and starts again', { timeout: 400_000 }, async () => {
    const node = pinnedNode();
    // A learner's edit to a template file survives the start.
    const mine = join(root, 'workspace', 'lib', 'store.ts');
    const before = existsSync(mine) ? readFileSync(mine, 'utf8') : null;
    if (before !== null) writeFileSync(mine, before + '\n// my note\n');
    const s = await createSupervisor({ root, content: root, node });
    let second;
    try {
      if (before !== null) assert.match(readFileSync(mine, 'utf8'), /\/\/ my note/);
      assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+$/);
      const port = Number(s.url.split(':').pop());
      assert.ok(port < 4000 || port > 5050);
      const res = await fetch(`${s.url}/exercises/06-data-fetching`);
      assert.equal(res.status, 200);
      assert.match(await res.text(), /Exercise 6: data fetching/);
      const pid = s.main.proc.pid;
      const kids = childPids(pid);
      await s.close();
      assert.ok(await refused(s.url), 'the port is closed after stop');
      await new Promise((r) => setTimeout(r, 500));
      assert.ok(!alive(pid), 'next dev is gone');
      for (const k of kids) assert.ok(!alive(k), `its child ${k} is gone`);
      second = await createSupervisor({ root, content: root, node });
      const again = await fetch(`${second.url}/`);
      assert.equal(again.status, 200);
    } finally {
      await s.close();
      await second?.close();
      if (before !== null) writeFileSync(mine, before);
    }
  });

  it('reports a dev server that cannot start', { timeout: 60_000 }, async () => {
    const dev = new DevServer({ name: 'test', root: join(root, 'no-such-root'), cwd: root });
    await assert.rejects(dev.start(), /missing from this plugin/);
  });
});

describe('a check through the Node helper', { timeout: 600_000 }, () => {
  let helper;
  const step = (lesson, stepDir) => {
    const dir = join(root, 'lessons', lesson, 'steps', stepDir);
    const ext = existsSync(join(dir, 'solution.tsx')) ? 'tsx' : 'ts';
    return {
      id: stepDir.replace(/^\d+-/, ''),
      key: `${lesson}/${stepDir}`,
      title: stepDir,
      check: { type: 'script' },
      starter: readFileSync(join(dir, `starter.${ext}`), 'utf8'),
      solution: readFileSync(join(dir, `solution.${ext}`), 'utf8'),
      checks: readFileSync(join(dir, 'checks.js'), 'utf8'),
      extra: {},
    };
  };
  const run = (s, code) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      services: 'harness/services.mjs',
      timeoutMs: 90_000,
      memoryMb: 256,
      setupTimeoutMs: 120_000,
      step: s,
      code,
    });

  before(async () => {
    helper = await startHelper({ node: pinnedNode(), roots: [root] });
  });
  after(() => helper?.stop());

  it('passes a solution with two files and fails its starter', { timeout: 300_000 }, async () => {
    const s = step('01-app-router', '01-pages');
    const good = await run(s, s.solution);
    assert.equal(good.passed, true, JSON.stringify(good.checks));
    const bad = await run(s, s.starter);
    assert.equal(bad.passed, false);
  });

  it('removes a file an earlier attempt put in the wrong place', { timeout: 300_000 }, async () => {
    const s = step('01-app-router', '01-pages');
    const wrong = '// ==== file: app/exercises/01-routing/about.tsx ====\nexport default function A() { return <h1>About us</h1>; }\n';
    const r = await run(s, wrong);
    assert.equal(r.passed, false);
    assert.match(JSON.stringify(r.checks), /404/);
    const good = await run(s, s.solution);
    assert.equal(good.passed, true, JSON.stringify(good.checks));
    assert.ok(!existsSync(join(root, 'workspace', 'app', 'exercises', '01-routing', 'about.tsx')));
  });

  it('explains a buffer without file markers', { timeout: 120_000 }, async () => {
    const r = await run(step('01-app-router', '01-pages'), 'export default function A() {}');
    assert.equal(r.passed, false);
    assert.match(r.checks[0].message, /file marker/);
  });

  it('shows the build error and recovers on the next check', { timeout: 300_000 }, async () => {
    const s = step('01-app-router', '02-layout');
    const broken = s.solution.replace('return (', 'return ((');
    const r = await run(s, broken);
    assert.equal(r.passed, false);
    const logs = r.output.find((o) => o.type === 'logs');
    assert.ok(logs, 'the dev server output is shown');
    assert.equal(r.checks[0].label, 'Your code compiles');
    assert.match(r.checks[0].message, /^app\/exercises\/02-layouts\/layout\.tsx, line \d+: /);
    assert.ok(!JSON.stringify(logs).includes(root.split('\\').join('/')), 'no absolute paths');
    const other = step('02-server-client', '01-like-button');
    const ok = await run(other, other.solution);
    assert.equal(ok.passed, true, JSON.stringify(ok.checks));
  });
});
