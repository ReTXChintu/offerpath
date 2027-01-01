// Runs the lessons' steps against a REAL Elasticsearch, with the same harness:
// every solution must pass there too. Run it with Node 22 after the model or a step changed.
//
//   node plugins/elasticsearch/deps/reference/against-real.mjs http://127.0.0.1:9200 [part of a step's key]
//
// Only for a throwaway server of your own: every run deletes all its indices.
import { fork } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const root = join(dirname(self), '..', '..');

if (process.send) {
  // One step in a process of its own, as in the app.
  process.once('message', async (job) => {
    const harness = await import('../../harness/index.mjs');
    await harness.prepare({});
    process.send(await harness.check(job), () => process.exit(0));
  });
} else {
  const [, , url, only = ''] = process.argv;
  if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url ?? '')) throw new Error('Give the address of a local test server, e.g. http://127.0.0.1:9200');
  const { bundlePlugin } = await import('../../../build.mjs');
  const { withVariant } = await import('@offerpath/playgrounds');
  const { plugin } = await bundlePlugin('elasticsearch');
  const steps = plugin.lessons.flatMap((l) => l.steps.filter((s) => s.kind === 'code').flatMap((s) => [{ key: s.key, s }, ...s.variants.map((v) => ({ key: `${s.key} (${v.id})`, s: withVariant(s, v) }))]));
  let failed = 0;
  for (const { key, s } of steps) {
    if (!key.includes(only)) continue;
    const all = await (await fetch(`${url}/_cat/indices?format=json&h=index&expand_wildcards=open`)).json();
    for (const { index } of all) if (!index.startsWith('.')) await fetch(`${url}/${index}`, { method: 'DELETE' });
    const workDir = mkdtempSync(join(tmpdir(), 'es-real-'));
    const started = Date.now();
    const result = await new Promise((resolve) => {
      const child = fork(self, { cwd: root, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
      child.once('message', resolve);
      child.once('exit', (code) => resolve({ checks: [{ ok: false, label: 'It ran', message: `exit code ${code}` }] }));
      child.send({ step: { key: s.key, checks: s.checks, extra: s.extra }, code: s.solution, workDir, reference: url });
    });
    rmSync(workDir, { recursive: true, force: true });
    const red = result.checks.filter((c) => !c.ok);
    if (red.length) failed++;
    console.log(`${red.length ? 'FAIL' : 'ok  '} ${key} (${((Date.now() - started) / 1000).toFixed(1)} s)${red.map((c) => `\n       ${c.label}: ${c.message} ${c.got ? `got ${c.got} want ${c.expected}` : ''}`).join('')}`);
  }
  process.exit(failed ? 1 : 0);
}
