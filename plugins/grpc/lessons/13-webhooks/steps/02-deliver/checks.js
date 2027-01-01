import { createHmac } from 'node:crypto';

const SECRET = 'whsec_1';
const DELAYS = [5000, 60_000, 600_000];

export default async function check(ctx, t) {
  const mod = await ctx.load(['deliver']);
  if (!mod) return;
  const event = { id: 'ev1', type: 'order.delivered', order: 'o1', customer: 'Zoë' };
  /** A customer's server: each answer in turn (a status, 'hang', or a redirect), and what it got. */
  async function customer(...answers) {
    const got = [];
    const elsewhere = [];
    const web = await ctx.serve(async (req, res) => {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks).toString();
      if (req.url === '/elsewhere') {
        elsewhere.push(body);
        return res.writeHead(200).end();
      }
      const answer = answers[got.length] ?? answers.at(-1);
      const [, time, signature] = /^t=(\d+),v1=([0-9a-f]+)$/.exec(req.headers['x-signature'] ?? '') ?? [];
      got.push({ at: ctx.clock.now(), method: req.method, type: req.headers['content-type'], id: req.headers['x-event-id'], body, age: ctx.clock.now() / 1000 - Number(time), genuine: signature === createHmac('sha256', SECRET).update(`${time}.${body}`).digest('hex') });
      ctx.trace(`attempt ${got.length} ← ${typeof answer === 'object' ? '302 to /elsewhere' : answer}`);
      if (answer === 'hang') return;
      if (typeof answer === 'object') return res.writeHead(302, { location: '/elsewhere' }).end();
      res.writeHead(answer).end('ok');
    });
    const r = await ctx.until(Promise.resolve().then(() => mod.deliver(event, { url: `${web.url}/hook`, secret: SECRET, delays: DELAYS })), { maxMs: 3_600_000 });
    await ctx.advance(10);
    return { got, elsewhere, waits: got.slice(1).map((g, i) => Math.round((g.at - got[i].at) / 1000)), result: r.stuck ? 'it never finished' : r.error ? `it rejected: ${ctx.describe(r.error)}` : r.value };
  }

  const a = await customer(200);
  t.equal([a.result, a.got.length], [{ delivered: true, attempts: 1 }, 1], 'The server answers 200: delivered at the first attempt');
  const first = a.got[0];
  t.ok(first?.method === 'POST' && /^application\/json/.test(first.type ?? '') && first.id === 'ev1' && ctx.show(JSON.parse(first.body || '{}')) === ctx.show(event), 'It is a POST with the event as JSON and its id in x-event-id', `The server got ${ctx.show(first)}.`);
  t.ok(first?.genuine && first.age <= 1, 'The signature is right, and its time is now');
  t.equal((await customer(204)).result, { delivered: true, attempts: 1 }, '204 is a success too');

  const b = await customer(500, 503, 200);
  t.equal([b.result, b.waits], [{ delivered: true, attempts: 3 }, [5, 60]], '500, then 503, then 200: delivered at the third attempt, after 5 and 60 seconds', `The result was ${ctx.show(b.result)}, with waits of ${b.waits.join(' and ') || 'nothing'} seconds.`);
  t.ok(b.got.length === 3 && b.got.every((g) => g.id === 'ev1' && g.body === b.got[0].body), 'Each attempt has the same id and the same body', 'The receiver recognises a repetition by the id.');
  t.ok(b.got.length === 3 && b.got.every((g) => g.genuine && g.age <= 1), 'Each attempt has a fresh time and signature', `The signatures were ${b.got.map((g) => Math.round(g.age)).join(', ')} seconds old. After five minutes every receiver refuses them.`);

  const c = await customer('hang', 200);
  t.equal([c.result, c.waits], [{ delivered: true, attempts: 2 }, [15]], 'A server that never answers: after 10 seconds it is a failure, and the next attempt comes 5 seconds later', `The result was ${ctx.show(c.result)}, and the second attempt came after ${c.waits[0] ?? '–'} seconds.`);
  const d = await customer({ redirect: true });
  t.ok(d.elsewhere.length === 0 && d.result.delivered === false, 'A redirect is not followed and not a success', `${d.elsewhere.length ? 'The signed event went to an address that nobody has registered.' : `The result was ${ctx.show(d.result)}.`}`);
  const e = await customer(404);
  t.equal([e.result, e.got.length, e.waits], [{ delivered: false, attempts: 4, gone: false }, 4, [5, 60, 600]], 'It always fails: four attempts, then `delivered: false`', `The result was ${ctx.show(e.result)} after ${e.got.length} attempt(s).`);
  const f = await customer(500, 410);
  t.equal([f.result, f.got.length], [{ delivered: false, attempts: 2, gone: true }, 2], '410 at the second attempt: it stops for good', `The result was ${ctx.show(f.result)} after ${f.got.length} attempt(s).`);
  const g = await ctx.until(Promise.resolve().then(() => mod.deliver(event, { url: 'http://127.0.0.1:1/hook', secret: SECRET, delays: [1000] })));
  t.equal(g.error ? `it rejected: ${ctx.describe(g.error)}` : g.value, { delivered: false, attempts: 2, gone: false }, 'Nobody listens at that address: the same as a failure, and no rejection');
}
