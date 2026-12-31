// Tests for the Redis plugin's server, wire and harness, the last one through
// the real Node helper and the real dependency pack:
//
//   node scripts/playgrounds/build-packs.mjs redis --install
//   node --test plugins/redis/deps/harness.test.mjs
//
// (In deps/, so the app doesn't ship it with the plugin's files.)
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { startHelper } from '@offerpath/playgrounds/node-helper/client';

import { noteFolder, serverBinary, startServer, sweepServers, talk } from '../harness/server.mjs';
import { commandReader, openWire } from '../harness/wire.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = join(root, '..', '..');
/** A folder with a space in its name, as a Windows user's often has. */
const temp = mkdtempSync(join(tmpdir(), 'redis lab '));
after(() => rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (fn, ms = 5000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(20)) if (await fn()) return true;
  return false;
};
const connects = (port, host) =>
  new Promise((resolve) => {
    const s = net.connect({ port, host, timeout: 1500 }, () => (s.destroy(), resolve(true)));
    s.on('error', () => resolve(false));
    s.on('timeout', () => (s.destroy(), resolve(false)));
  });

describe('the pack', () => {
  it('has the server, what it was built from, and its licences', () => {
    const folder = dirname(serverBinary(root));
    const pin = JSON.parse(readFileSync(join(repo, 'scripts', 'playgrounds', 'valkey', 'valkey.json'), 'utf8'));
    const built = JSON.parse(readFileSync(join(folder, 'valkey.json'), 'utf8'));
    assert.deepEqual([built.version, built.source], [pin.version, pin.source.sha256]);
    const licences = readdirSync(join(folder, 'licenses'));
    for (const name of ['NOTICE.txt', 'valkey-COPYING.txt', 'lua-COPYRIGHT.txt']) assert.ok(licences.includes(name), name);
  });
});

describe('the server', () => {
  it('starts in a folder with a space, answers only with the password and only on 127.0.0.1, and leaves nothing', async () => {
    const dir = join(temp, 'one run');
    mkdirSync(dir);
    const server = await startServer({ root, dir });
    assert.match(await talk(server, ['PING']), /\+PONG/);
    assert.match(await talk({ ...server, password: 'wrong' }, ['GET x']), /WRONGPASS[\s\S]*NOAUTH/);
    const outside = Object.values(networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal);
    if (outside) assert.equal(await connects(server.port, outside.address), false, 'it can be reached from the network');
    assert.match(await talk(server, ['INFO server']), /redis_version:7\.2\.\d+[\s\S]*valkey_version:8\.1\.\d+/);
    assert.equal(readdirSync(noteFolder(root)).includes(`${server.port}.json`), true);

    server.stop();
    assert.ok(await until(() => !alive(server.pid)), 'the process is still there');
    assert.deepEqual(readdirSync(dir), [], 'it wrote something to disk');
    assert.equal(readdirSync(noteFolder(root)).includes(`${server.port}.json`), false);
  });
  it('is swept when its run is gone, and not before', async () => {
    const server = await startServer({ root, dir: temp });
    await sweepServers(root);
    assert.ok(alive(server.pid), 'a running run lost its server');
    // As if the run that started it had been killed: a process id nobody has.
    writeFileSync(join(noteFolder(root), `${server.port}.json`), JSON.stringify({ ...server, parent: 2 ** 30 }));
    assert.equal(await sweepServers(root), 1);
    assert.ok(await until(() => !alive(server.pid)), 'the process is still there');
  });
});

describe('the wire', () => {
  it('reads commands from any cut of the bytes', () => {
    const bytes = Buffer.from('*3\r\n$3\r\nSET\r\n$1\r\nk\r\n$6\r\nä\r\nb!\r\nPING\r\n*1\r\n$4\r\nINCR\r\n'.replace('$6', `$${Buffer.byteLength('ä\r\nb!')}`));
    for (const size of [1, 2, 3, 7, bytes.length]) {
      const seen = [];
      const read = commandReader((args) => seen.push(args));
      for (let i = 0; i < bytes.length; i += size) read(bytes.subarray(i, i + size));
      assert.deepEqual(seen, [['SET', 'k', 'ä\r\nb!'], ['PING'], ['INCR']], `${size} bytes at a time`);
    }
  });

  describe('with a server', () => {
    let server;
    let wire;
    let Redis;
    let redis;
    let direct;
    before(async () => {
      ({ Redis } = await import('ioredis'));
      server = await startServer({ root, dir: temp });
      wire = await openWire(server);
      const options = (port) => ({ host: '127.0.0.1', port, password: server.password });
      redis = new Redis(options(wire.port));
      direct = new Redis(options(server.port));
      redis.on('error', () => undefined);
      await redis.ping();
      wire.reset();
    });
    after(() => {
      redis.disconnect();
      direct.disconnect();
      wire.close();
      server.stop();
    });

    it('counts commands and round trips', async () => {
      for (let i = 0; i < 5; i++) await redis.incr('n');
      assert.deepEqual([wire.trips, wire.count('incr')], [5, 5]);
      wire.reset();
      const p = redis.pipeline();
      for (let i = 0; i < 300; i++) p.get(`k${i}`);
      await p.exec();
      assert.equal(wire.count('get'), 300);
      assert.ok(wire.trips <= 3, `${wire.trips} round trips`);
    });

    it('a crash lets through what was sent together, and nothing that waits for an answer', async () => {
      const client = () => {
        const c = new Redis({ host: '127.0.0.1', port: wire.port, password: server.password, retryStrategy: null });
        c.on('error', () => undefined);
        return c;
      };
      const one = client();
      await one.ping();
      let dead = wire.crashAfter((name) => name === 'incr');
      const two = (async () => {
        await one.incr('bad');
        await one.expire('bad', 100);
      })();
      await assert.rejects(two);
      await dead;
      assert.deepEqual([await direct.get('bad'), await direct.ttl('bad')], ['1', -1]);

      const other = client();
      await other.ping();
      dead = wire.crashAfter((name) => name === 'incr');
      await assert.rejects(other.multi().incr('good').expire('good', 100).exec());
      await dead;
      assert.deepEqual([await direct.get('good'), (await direct.ttl('good')) > 90], ['1', true]);
    });

    it('lets somebody in between a command and its answer, once', async () => {
      await direct.set('who', 'me');
      wire.interleave(() => direct.set('who', 'other'));
      assert.deepEqual([await redis.get('who'), await redis.get('who')], ['me', 'other']);
    });

    it('breaks connections, and lets new ones in again', async () => {
      assert.ok(await until(async () => (await redis.ping()) === 'PONG'));
      wire.cut({ stayDown: true });
      const strict = new Redis({ host: '127.0.0.1', port: wire.port, password: server.password, retryStrategy: null, maxRetriesPerRequest: 0 });
      strict.on('error', () => undefined);
      await assert.rejects(strict.ping());
      wire.up();
      assert.equal(await redis.ping(), 'PONG');
    });
  });
});

describe('the harness, through the Node helper', () => {
  let helper;
  before(async () => {
    const pin = JSON.parse(readFileSync(join(repo, 'plugins', 'runtime-node.json'), 'utf8'));
    const platform = `${process.platform}-${process.arch}`;
    const pinned = join(repo, '.cache', 'playground-packs', `node-v${pin.version}-${platform}`, pin.builds[platform].binary);
    // Only what the desktop gives the helper (`minimal_env` in crates/offerpath-playgrounds/src/helper.rs):
    // no TEMP, no HOME, no APPDATA.
    const env = {};
    for (const k of ['PATH', 'Path', 'SystemRoot', 'windir', 'COMSPEC', 'PATHEXT', 'LANG']) if (process.env[k] !== undefined) env[k] = process.env[k];
    helper = await startHelper({ node: existsSync(pinned) ? pinned : process.execPath, roots: [root], env });
  });
  after(() => helper?.stop());
  const run = (code, checks, limits = {}) =>
    helper.run({
      root,
      content: root,
      harness: 'harness/index.mjs',
      services: 'harness/services.mjs',
      timeoutMs: 20_000,
      setupTimeoutMs: 60_000,
      memoryMb: 384,
      ...limits,
      step: { id: 's', key: 'l/s', title: 's', check: { type: 'script' }, starter: '', solution: '', checks, extra: {} },
      code,
    });
  const go = `export default async (ctx, t) => { const { go } = await ctx.load(['go']); t.equal(await ctx.call('go runs', () => go(ctx.redis, ctx), 1500), 'ok', 'It is ok'); };`;
  const red = (r) => r.checks.find((c) => !c.ok);
  const servers = () => readdirSync(noteFolder(root)).length;

  it('gives every run an empty server of its own, also side by side', async () => {
    const code = `export const go = async (redis) => { const before = await redis.dbsize(); await redis.incr('x'); await new Promise((r) => setTimeout(r, 200)); const x = await redis.incr('x'); await redis.flushall(); return before === 0 && x === 2 ? 'ok' : before + ' ' + x; };`;
    const runs = await Promise.all([run(code, go), run(code, go), run(code, go)]);
    for (const r of runs) assert.equal(r.passed, true, JSON.stringify(r.checks));
    assert.ok(await until(() => servers() === 0), 'a server was left behind');
  });

  it('turns the usual mistakes into one red line', async () => {
    const cases = [
      ['export const go = (;', /syntax error/],
      ['export const other = 1;', /Keep `export` and the name `go`/],
      [`export const go = async (redis) => redis.incrby('x', 'much');`, /It threw: ERR value is not an integer or out of range/],
      [`export const go = async () => {\n  throw new TypeError('no');\n};`, /TypeError: no \(your code, line 2\)/],
      ['export const go = () => new Promise(() => {});', /did not finish in 1.5 seconds/],
      [`export const go = async () => { Promise.reject(new Error('lost')); await new Promise((r) => setTimeout(r, 20)); return 'ok'; };`, /nothing caught it: lost/],
    ];
    for (const [code, message] of cases) {
      const r = await run(code, go);
      assert.equal(r.passed, false);
      assert.match(red(r)?.message ?? '', message, code);
    }
  });

  it('shows no password, port or folder', async () => {
    const r = await run(`export const go = async (redis, ctx) => { console.log(redis.options.password, ctx.workDir, 'redis at 127.0.0.1:' + redis.options.port); return 'ok'; };`, go);
    const text = JSON.stringify(r);
    assert.equal(r.passed, true, text);
    assert.doesNotMatch(text, /[0-9a-f]{36}/);
    assert.doesNotMatch(text, /127\.0\.0\.1:\d+|run-\w{6}/);
  });

  it('an endless loop and a memory hog are stopped, and their servers go too', async () => {
    const loop = await run('export const go = () => { for (;;); };', go, { timeoutMs: 1500 });
    assert.equal(loop.stopped, true);
    assert.match(loop.checks[0].message, /Stopped after 1.5 seconds/);
    const hog = await run('export const go = () => { const all = []; for (;;) all.push(new Array(1e5).fill(all.length)); };', go, { memoryMb: 96 });
    assert.match(hog.checks[0].message, /more than 96 MB of memory/);
    assert.ok(await until(() => servers() === 0, 8000), 'a server was left behind');
    assert.equal((await run(`export const go = () => 'ok';`, go)).passed, true);
  });

  it('BullMQ works on it: retries, a delay, a flow, a schedule and a job of a killed process', async () => {
    const code = `
      import { Worker } from 'bullmq';
      export const go = () => 'ok';
      export const work = (connection, name, fn, options) => new Worker(name, fn, { connection, ...options });`;
    const checks = `
      import { FlowProducer } from 'bullmq';
      export default async (ctx, t) => {
        const { work } = await ctx.load(['work']);
        const { connection } = ctx;
        const queue = await ctx.queue('q');
        const events = await ctx.events('q');
        const seen = [];
        const worker = work(connection, 'q', async (job) => { seen.push(job.name); if (job.name === 'retry' && job.attemptsMade < 2) throw new Error('again'); return job.attemptsMade; });
        const retry = await queue.add('retry', {}, { attempts: 3, backoff: { type: 'exponential', delay: 10 } });
        t.equal(await retry.waitUntilFinished(events, 5000), 2, 'the third attempt works');
        const added = Date.now();
        const late = await queue.add('late', {}, { delay: 150 });
        await late.waitUntilFinished(events, 5000);
        t.ok(Date.now() - added >= 145, 'a delayed job waits');
        await queue.upsertJobScheduler('tick', { every: 60 }, { name: 'tick' });
        t.ok(await ctx.until(() => seen.filter((n) => n === 'tick').length >= 3), 'a schedule repeats');
        await queue.removeJobScheduler('tick');
        const flows = new FlowProducer({ connection });
        const kids = work(connection, 'kids', async (job) => job.data.n * 2);
        const parents = work(connection, 'parents', async (job) => Object.values(await job.getChildrenValues()).sort());
        const { job } = await flows.add({ name: 'p', queueName: 'parents', children: [1, 2, 3].map((n) => ({ name: 'k', queueName: 'kids', data: { n } })) });
        t.equal(await job.waitUntilFinished(await ctx.events('parents'), 5000), [2, 4, 6], 'a flow collects its children');

        const stuck = await ctx.queue('stuck');
        const p = ctx.process(\`
          import { Worker } from 'bullmq';
          const connection = JSON.parse(process.env.REDIS);
          new Worker('stuck', async () => { process.send({ type: 'started' }); await new Promise(() => {}); }, { connection, lockDuration: 400, stalledInterval: 150 });\`);
        const crashed = await stuck.add('j', {});
        t.equal((await p.message('started', 8000))?.type, 'started', 'the process works on it');
        await p.kill();
        const rescue = work(connection, 'stuck', async () => 'rescued', { lockDuration: 400, stalledInterval: 150 });
        t.equal(await crashed.waitUntilFinished(await ctx.events('stuck'), 6000), 'rescued', 'another worker takes the stalled job');
        void [worker, kids, parents, rescue];
      };`;
    const r = await run(code, checks);
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });

  it('a server in cluster mode refuses keys of different slots', async () => {
    const r = await run(
      `export const go = async (redis, ctx) => { const c = await ctx.cluster(); await c.mset('{a}1', 1, '{a}2', 2); return c.mset('a', 1, 'b', 2).catch((e) => (/CROSSSLOT/.test(e.message) ? 'ok' : e.message)); };`,
      go.replace('1500', '8000'),
    );
    assert.equal(r.passed, true, JSON.stringify(r.checks));
  });

  it('stops its servers when the helper stops in the middle of a run', async () => {
    const running = run('export const go = () => new Promise((r) => setTimeout(r, 1400));', go);
    assert.ok(await until(() => servers() === 1), 'no server came up');
    const [note] = readdirSync(noteFolder(root)).map((f) => JSON.parse(readFileSync(join(noteFolder(root), f), 'utf8')));
    await helper.stop();
    helper = null;
    await running.catch(() => undefined);
    assert.ok(await until(async () => (await talk(note, ['PING'], 300)) === null), 'the server is still there');
  });
});
