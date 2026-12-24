import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Plain JS, not built: the desktop ships these files as they are (types in client.d.mts).
import { startHelper } from '../../node-helper/client.mjs';

interface Helper {
  info: { node: string; pid: number };
  child: { pid: number; exitCode: number | null };
  run(job: Record<string, unknown>): Promise<{
    passed: boolean;
    stopped?: boolean;
    checks: { id: string; label: string; ok: boolean; message?: string; info?: string }[];
    output: unknown[];
    ms: number;
  }>;
  ping(): Promise<{ running: number }>;
  stop(graceMs?: number): Promise<void>;
}

/** A fake plugin root: node_modules (one tiny package), content with harnesses. */
let root: string;
const harness = (name: string, body: string) =>
  writeFileSync(join(root, 'content', 'harness', name), body);

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'op-helper-'));
  mkdirSync(join(root, 'node_modules', 'tiny-dep'), { recursive: true });
  writeFileSync(
    join(root, 'node_modules', 'tiny-dep', 'package.json'),
    JSON.stringify({ name: 'tiny-dep', version: '1.0.0', type: 'module', main: 'index.js' }),
  );
  writeFileSync(
    join(root, 'node_modules', 'tiny-dep', 'index.js'),
    'export const twice = (n) => n * 2;\n',
  );
  mkdirSync(join(root, 'content', 'harness'), { recursive: true });
  // Evaluates the learner's code as a module in the work folder, so it can import the pack.
  harness(
    'ok.mjs',
    `import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { twice } from 'tiny-dep';
export async function check({ code, workDir, step }) {
  const file = join(workDir, 'learner.mjs');
  writeFileSync(file, code);
  const mod = await import(pathToFileURL(file).href);
  const got = mod.default(21);
  return {
    checks: [{ id: 'answer', label: 'Returns 42', ok: got === twice(21), expected: '42', got: String(got) }],
    output: [{ type: 'text', tone: 'info', text: 'step ' + step.id + ' env ' + (process.env.SECRET_TOKEN ?? 'clean') }],
  };
}`,
  );
  harness(
    'services.mjs',
    `let n = 0; export async function start() { n++; return { port: 1234, starts: n }; }
export async function stop() {}`,
  );
  harness(
    'svc.mjs',
    `export async function check({ services }) {
  return { checks: [{ id: 's', label: 'service', ok: services?.port === 1234, info: String(services?.starts) }] };
}`,
  );
});

afterAll(async () => {
  // The helper removes its work folders a moment after each run; Windows may still hold one.
  await new Promise((r) => setTimeout(r, 1000));
  try {
    rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* a temp folder: the OS cleans it */
  }
});

const job = (harnessFile: string, code: string, extra: Record<string, unknown> = {}) => ({
  root,
  content: join(root, 'content'),
  harness: `harness/${harnessFile}`,
  step: { id: 'one', key: 'l/one' },
  code,
  timeoutMs: 3000,
  memoryMb: 64,
  ...extra,
});

describe('the Node helper', () => {
  let helper: Helper;
  beforeAll(async () => {
    helper = await startHelper({ roots: [], env: { ...process.env, SECRET_TOKEN: 'leak' } });
  });
  afterAll(async () => {
    await helper.stop();
  });

  it('starts and says which Node it runs', async () => {
    expect(helper.info.node).toMatch(/^v\d+/);
    expect((await helper.ping()).running).toBe(0);
  });

  it('runs a check in a child, resolving packages from the plugin root, with a clean env', async () => {
    const run = await helper.run(job('ok.mjs', 'export default (n) => n * 2;'));
    expect(run.passed).toBe(true);
    expect(run.checks[0]).toMatchObject({ id: 'answer', ok: true });
    expect(JSON.stringify(run.output)).toContain('env clean');
    const red = await helper.run(job('ok.mjs', 'export default (n) => n;'));
    expect(red.passed).toBe(false);
    expect(red.checks[0]).toMatchObject({ ok: false, expected: '42', got: '21' });
  });

  it('stops a run that takes too long, and keeps working after', async () => {
    const t = Date.now();
    const run = await helper.run(
      job('ok.mjs', 'while (true) {}\nexport default (n) => n;', { timeoutMs: 1000 }),
    );
    expect(Date.now() - t).toBeLessThan(15_000);
    expect(run.stopped).toBe(true);
    expect(run.checks[0]!.message).toMatch(/Stopped after 1 seconds/);
    const again = await helper.run(job('ok.mjs', 'export default (n) => n * 2;'));
    expect(again.passed).toBe(true);
  });

  it('stops a run that uses more memory than its cap', async () => {
    const run = await helper.run(
      job(
        'ok.mjs',
        'const keep = []; while (true) keep.push(new Array(100000).fill("x" + keep.length));\nexport default (n) => n;',
        { timeoutMs: 30_000, memoryMb: 64 },
      ),
    );
    expect(run.passed).toBe(false);
    expect(run.stopped).toBe(true);
    expect(run.checks[0]!.message).toMatch(/more than 64 MB/);
  });

  it('reports a harness that does not load', async () => {
    const run = await helper.run(job('missing.mjs', ''));
    expect(run.passed).toBe(false);
    expect(run.checks[0]!.id).toBe('load');
  });

  it('starts a plugin’s services once and shares them', async () => {
    const first = await helper.run(job('svc.mjs', '', { services: 'harness/services.mjs' }));
    const second = await helper.run(job('svc.mjs', '', { services: 'harness/services.mjs' }));
    expect(first.passed).toBe(true);
    expect(second.checks[0]!.info).toBe('1');
  });

  it('refuses plugin files outside the plugin root', async () => {
    const run = await helper.run({ ...job('ok.mjs', ''), content: tmpdir() });
    expect(run.passed).toBe(false);
    expect(run.checks[0]!.id).toBe('setup');
  });
});

describe('stopping the helper', () => {
  it('stops cleanly, also with a run in flight', async () => {
    const helper: Helper = await startHelper();
    const pending = helper.run(
      job('ok.mjs', 'while (true) {}\nexport default 1;', { timeoutMs: 60_000 }),
    );
    await new Promise((r) => setTimeout(r, 1500));
    await helper.stop();
    expect(helper.child.exitCode).toBe(0);
    const run = await pending.catch(() => null);
    if (run) expect(run.stopped).toBe(true);
  });
});
