// Tests for the AWS plugin's harness: where the emulator is (the plugin's
// `endpoint` setting) and the one red line when it can't be reached. No
// emulator is needed; it uses the real pack (the SDK), so build it first:
//
//   node scripts/playgrounds/build-packs.mjs aws --install
//   node --test plugins/aws/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const pluginDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const { check, isNetworkError, reachable, resolveEndpoint, unreachableMessage, DOCKER_COMMAND } =
  await import('../harness/index.mjs');

const temps = [];
const tempRoot = (settings) => {
  const dir = mkdtempSync(join(tmpdir(), 'op-aws-test-'));
  temps.push(dir);
  if (settings !== undefined)
    writeFileSync(join(dir, 'settings.json'), typeof settings === 'string' ? settings : JSON.stringify(settings));
  return dir;
};
after(() => {
  for (const d of temps) rmSync(d, { recursive: true, force: true });
});

describe('aws harness: the endpoint setting', { timeout: 30_000 }, () => {
  it('uses settings.json in the plugin root', { timeout: 5_000 }, () => {
    const root = tempRoot({ endpoint: 'http://127.0.0.1:4566/' });
    assert.equal(resolveEndpoint(root, pluginDir), 'http://127.0.0.1:4566');
  });

  it('falls back to the manifest default without settings.json', { timeout: 5_000 }, () => {
    assert.equal(resolveEndpoint(tempRoot(), pluginDir), 'http://100.64.0.12:4566');
  });

  it('ignores an empty, broken or non-URL setting', { timeout: 5_000 }, () => {
    for (const bad of [{ endpoint: '' }, { endpoint: 'not a url' }, { endpoint: 42 }, '{ broken json', {}]) {
      assert.equal(resolveEndpoint(tempRoot(bad), pluginDir), 'http://100.64.0.12:4566', JSON.stringify(bad));
    }
  });

  it('falls back to the office server when there is no manifest either', { timeout: 5_000 }, () => {
    assert.equal(resolveEndpoint(tempRoot(), tempRoot()), 'http://100.64.0.12:4566');
  });
});

describe('aws harness: an unreachable emulator', { timeout: 60_000 }, () => {
  it('says where it looked and how to fix it', { timeout: 5_000 }, () => {
    const msg = unreachableMessage('http://100.64.0.12:4566');
    assert.match(msg, /Can't reach the AWS emulator at http:\/\/100\.64\.0\.12:4566\./);
    assert.match(msg, /Is Tailscale connected\?/);
    assert.ok(msg.includes(DOCKER_COMMAND), msg);
    assert.match(DOCKER_COMMAND, /-p 4566:5000 .*motoserver\/moto/);
    assert.match(msg, /"Local Docker" in the plugin's settings/);
  });

  it('knows a network error from an AWS error', { timeout: 5_000 }, () => {
    assert.equal(isNetworkError(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:4566'), { code: 'ECONNREFUSED' })), true);
    assert.equal(isNetworkError(new TypeError('fetch failed', { cause: { code: 'EHOSTUNREACH' } })), true);
    assert.equal(isNetworkError(Object.assign(new Error('The specified key does not exist.'), { name: 'NoSuchKey' })), false);
  });

  it('reachable() is true for any HTTP answer, false for a closed port', { timeout: 15_000 }, async () => {
    const server = createServer((_, res) => res.writeHead(404).end());
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();
    try {
      assert.equal(await reachable(`http://127.0.0.1:${port}`), true);
    } finally {
      await new Promise((r) => server.close(r));
    }
    assert.equal(await reachable(`http://127.0.0.1:${port}`, 3000), false);
  });

  it('a run is one red line with the fix', { timeout: 20_000 }, async () => {
    // A port that was free a moment ago: nothing answers there.
    const probe = createServer();
    await new Promise((r) => probe.listen(0, '127.0.0.1', r));
    const { port } = probe.address();
    await new Promise((r) => probe.close(r));
    const endpoint = `http://127.0.0.1:${port}`;
    const root = tempRoot({ endpoint });
    const workDir = mkdtempSync(join(root, 'run-'));
    const result = await check({
      step: { id: 'who-am-i', key: 'basics/who-am-i', checks: 'export default () => {};', extra: {} },
      code: 'export async function main() {}',
      workDir,
      root,
      content: pluginDir,
    });
    assert.equal(result.checks.length, 1, JSON.stringify(result.checks));
    const [line] = result.checks;
    assert.equal(line.ok, false);
    assert.equal(line.label, 'The AWS emulator answers');
    assert.equal(line.message, unreachableMessage(endpoint));
  });
});
