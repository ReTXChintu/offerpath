import { mock } from 'node:test';

export default async function check(ctx, t) {
  const m = await ctx.load(['gracefulShutdown']);
  if (!m) return;
  const turn = async () => {
    for (let i = 0; i < 30; i++) await Promise.resolve();
  };
  /** One shutdown on a fake clock: what was called, in order, with its time. */
  const run = async ({ openMs = 3000, dbMs = 500, closeError, dbError, timeoutMs = 20_000, signals = 1, until = 60_000 } = {}) => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 0 });
    const log = [];
    const note = (what) => log.push({ what, at: Date.now() });
    let exited = null;
    const server = {
      closeIdleConnections() {},
      closeAllConnections: () => note('open connections cut'),
      close(cb) {
        note('server.close');
        setTimeout(() => {
          note('last request done');
          cb?.(closeError);
        }, openMs);
        return server;
      },
    };
    const db = {
      end: () => {
        note('db.end');
        return new Promise((res, rej) => setTimeout(() => (dbError ? rej(dbError) : (note('db closed'), res())), dbMs));
      },
    };
    const exit = (code) => {
      if (exited === null) {
        exited = { code, at: Date.now() };
        note(`exit(${code})`);
      }
    };
    try {
      const handler = m.gracefulShutdown({ server, db, exit, timeoutMs });
      if (typeof handler !== 'function') throw new Error('gracefulShutdown should return a function: the one that is called on SIGTERM');
      for (let i = 0; i < signals; i++) handler()?.catch?.(() => {});
      for (let ms = 0; ms < until && !exited; ms += 100) {
        await turn();
        mock.timers.tick(100);
      }
      await turn();
    } finally {
      mock.timers.reset();
    }
    return { log, exited, order: log.map((x) => x.what) };
  };

  const good = await run();
  ctx.show('a normal shutdown', good.log.map((x) => `${String(x.at).padStart(6)} ms  ${x.what}`));
  const o = good.order;
  const before = (a, b) => o.includes(a) && o.includes(b) && o.indexOf(a) < o.indexOf(b);
  t.ok(o[0] === 'server.close', 'First it stops taking new connections', o.length ? `The first thing it did was ${o[0]}.` : 'Nothing happened on SIGTERM.');
  t.ok(before('last request done', 'exit(0)') && !o.includes('open connections cut'), 'It waits for the open requests', 'It didn’t wait for the last request: that caller gets an error.');
  t.ok(before('last request done', 'db.end'), 'The database closes after the last request', o.includes('db.end') ? 'The database was closed while a request was still running.' : 'The database was never closed.');
  t.ok(before('db closed', 'exit(0)'), 'Then it exits with 0', good.exited ? `It called exit(${good.exited.code}) before the database was closed.` : 'exit was never called: the pod waits for the SIGKILL.');

  const hang = await run({ openMs: 10 ** 9, timeoutMs: 5000 });
  t.ok(hang.exited?.code === 1 && Math.abs(hang.exited.at - 5000) <= 200, 'A request that hangs can’t hold it for ever', hang.exited ? `It called exit(${hang.exited.code}) after ${hang.exited.at} ms; wanted exit(1) after 5000.` : 'With a request that never ends, exit was never called.');
  const slowDb = await run({ dbMs: 10 ** 9, timeoutMs: 5000 });
  t.ok(slowDb.exited?.code === 1 && slowDb.exited.at <= 5200, 'Neither can the database', slowDb.exited ? `It called exit(${slowDb.exited.code}) after ${slowDb.exited.at} ms.` : 'The time limit must cover closing the database too.');

  const e1 = await run({ closeError: new Error('Server is not running') });
  const e2 = await run({ dbError: new Error('connection lost') });
  t.ok(e1.exited?.code === 1 && e2.exited?.code === 1, 'If closing fails, it exits with 1', `Closing the server with an error gave ${e1.exited ? `exit(${e1.exited.code})` : 'no exit'}, the database ${e2.exited ? `exit(${e2.exited.code})` : 'no exit'}.`);
  const twice = await run({ signals: 2 });
  t.equal(twice.order.filter((x) => x === 'server.close' || x === 'db.end'), ['server.close', 'db.end'], 'A second signal does nothing', 'The second SIGTERM started the shutdown again.');
}
