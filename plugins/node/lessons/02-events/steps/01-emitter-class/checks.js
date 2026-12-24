import { EventEmitter } from 'node:events';

function record(d) {
  const seen = [];
  d.on('progress', (p) => seen.push(['progress', p]));
  d.on('done', (n) => seen.push(['done', n]));
  d.on('error', (e) => seen.push(['error', e instanceof Error ? e.message : `not an Error: ${String(e)}`]));
  return seen;
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['Download']);
  if (!mod) return;
  const d = new mod.Download();
  t.ok(d instanceof EventEmitter, 'Download is an EventEmitter', 'Keep `extends EventEmitter`.');
  const seen = record(d);
  const r = (() => { try { d.start([10, 30, 60]); return null; } catch (e) { return e; } })();
  if (r) return t.fail('start([10, 30, 60]) runs', `It threw: ${ctx.describe(r)}`);
  t.equal(seen.filter(([n]) => n === 'progress').map(([, p]) => p), [10, 40, 100], 'progress: 10, 40, 100 (percent)',
    seen.some(([n, p]) => n === 'progress' && p > 100) ? 'You emitted bytes. Emit the percent of the total, rounded down.' : undefined);
  t.equal(seen.at(-1), ['done', 100], "'done' comes last, with 100 bytes");
  const odd = new mod.Download();
  const oddSeen = record(odd);
  odd.start([1, 1, 1]);
  t.equal(oddSeen.filter(([n]) => n === 'progress').map(([, p]) => p), [33, 66, 100], 'Percents are rounded down (33, 66, 100)');
  const bad = new mod.Download();
  const badSeen = record(bad);
  const threw = (() => { try { bad.start([10, null, 60]); return null; } catch (e) { return e; } })();
  if (threw) return t.fail("A missing chunk emits 'error'", `start threw "${threw.message}" instead. With an error listener attached, emit the error event; don't throw.`);
  t.equal(badSeen, [['progress', 14], ['error', 'Chunk 1 is missing']], "A missing chunk: one progress, then 'error', no 'done'");
  const lonely = new mod.Download();
  const unhandled = (() => { try { lonely.start([null]); return null; } catch (e) { return e; } })();
  t.ok(unhandled instanceof Error && unhandled.message === 'Chunk 0 is missing', "With no 'error' listener, Node throws the error itself",
    "Emitting 'error' with no listener should throw the error. Did you emit something else, or catch it?");
}
