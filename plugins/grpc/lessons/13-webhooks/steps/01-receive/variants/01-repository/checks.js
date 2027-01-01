import { createHmac } from 'node:crypto';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createReceiver']);
  if (!mod) return;
  const ids = new Set();
  const seen = {
    claim: async (id) => !ids.has(id) && !!ids.add(id),
    release: async (id) => void ids.delete(id),
  };
  const queued = [];
  let broken = false;
  const queue = {
    async push(item) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (broken) throw new Error('queue is down');
      queued.push(item);
    },
  };
  const web = await ctx.serve(mod.createReceiver({ secret: 'build-secret', seen, queue }));
  const sign = (body, secret = 'build-secret') => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
  const post = async (body, headers) => (await ctx.request(web.url, { method: 'POST', body, headers })).status;
  const why = () => (web.errors.length ? `Your handler threw: ${web.errors.at(-1)}` : undefined);

  const body = '{ "ref": "refs/heads/main",\n  "author": "Zoë" }';
  t.equal([await post(body, { 'x-hub-signature-256': sign(body), 'x-delivery': 'd1' }), queued], [202, [{ id: 'd1', event: JSON.parse(body) }]], 'A genuine event: 202, and it is in the queue with its id', why());
  t.equal([await post(body, { 'x-hub-signature-256': sign(body), 'x-delivery': 'd1' }), queued.length], [200, 1], 'The same delivery again: 200, and nothing new in the queue', why());
  const bad = [
    await post(body, { 'x-delivery': 'd2' }),
    await post(body, { 'x-hub-signature-256': 'sha256=abc', 'x-delivery': 'd2' }),
    await post(body, { 'x-hub-signature-256': sign(body).slice(7), 'x-delivery': 'd2' }),
    await post(body, { 'x-hub-signature-256': sign(body, 'guess'), 'x-delivery': 'd2' }),
    await post(body.replace('main', 'evil'), { 'x-hub-signature-256': sign(body), 'x-delivery': 'd2' }),
    await post(body, { 'x-hub-signature-256': sign(body) }),
  ];
  t.ok(bad.every((s) => s === 401), 'No signature, a short one, one without its prefix, a wrong secret, a changed body or no id: 401', `The answers were ${bad.join(', ')}.${why() ? ` ${why()}` : ''}`);
  t.ok(!ids.has('d2') && queued.length === 1, 'A refused request leaves nothing behind');
  broken = true;
  const failed = await post(body, { 'x-hub-signature-256': sign(body), 'x-delivery': 'd3' });
  broken = false;
  t.equal([failed, await post(body, { 'x-hub-signature-256': sign(body), 'x-delivery': 'd3' }), queued.length], [503, 202, 2], 'The queue is down: 503, and the next try of the sender gets through', why());
}
