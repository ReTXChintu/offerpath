import { createHmac } from 'node:crypto';

export default async function check(ctx, t) {
  const mod = await ctx.load(['createReceiver']);
  if (!mod) return;
  const ids = new Set();
  const released = [];
  const seen = {
    async claim(id) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (ids.has(id)) return false;
      ids.add(id);
      return true;
    },
    async release(id) {
      released.push(id);
      ids.delete(id);
    },
  };
  const queued = [];
  let broken = false;
  const queue = {
    async push(event) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      if (broken) throw new Error('queue: connection lost');
      queued.push(event);
    },
  };
  const web = await ctx.serve(mod.createReceiver({ secrets: ['whsec_new', 'whsec_old'], seen, queue }));
  const now = () => Math.floor(ctx.clock.now() / 1000);
  const sign = (body, { secret = 'whsec_new', time = now() } = {}) => createHmac('sha256', secret).update(`${time}.${body}`).digest('hex');
  const post = async (body, signature) => {
    const r = await ctx.request(web.url, { method: 'POST', body, headers: { 'content-type': 'application/json', ...(signature === undefined ? {} : { 'x-signature': signature }) } });
    return r.status;
  };
  const good = (body, options = {}) => post(body, `t=${options.time ?? now()},v1=${sign(body, options)}`);
  const why = () => (web.errors.length ? `Your handler threw: ${web.errors.at(-1)}` : undefined);

  // As a real sender writes it: with spaces, and letters that are more than one byte.
  const body = '{ "id": "ev1",  "type": "payment.succeeded",\n  "customer": "Zoë", "amount": 12.50 }';
  t.equal([await good(body), queued], [200, [JSON.parse(body)]], 'A genuine event: 200, and it is in the queue', why() ?? 'The signature is over the exact bytes of the body. Written again, this JSON has other spaces, and 12.5 instead of 12.50.');
  t.equal([await good(body), queued.length], [200, 1], 'The same event once more: 200, but it isn’t put into the queue again', `The queue has ${queued.length} entries now. A customer could be charged twice.`);
  const two = '{"id":"ev2","type":"payment.succeeded"}';
  t.equal([await good(two, { secret: 'whsec_old' }), queued.length], [200, 2], 'Signed with the old secret, which is still valid: 200', why());
  const three = '{"id":"ev3","type":"refund"}';
  t.equal([await post(three, `t=${now()},v1=${'0'.repeat(64)},v1=${sign(three)}`), queued.length], [200, 3], 'Two signatures in the header, and the second one fits: 200', why());

  const count = queued.length;
  const fake = '{"id":"ev9","type":"payment.succeeded"}';
  const bad = {
    'no header': await post(fake),
    'an empty one': await post(fake, ''),
    nonsense: await post(fake, 'hello'),
    'a short signature': await post(fake, `t=${now()},v1=abc`),
    'a wrong secret': await good(fake, { secret: 'guess' }),
    'a body that was changed': await post(fake.replace('payment', 'PAYMENT'), `t=${now()},v1=${sign(fake)}`),
    'no time': await post(fake, `v1=${sign(fake, { time: '' })}`),
  };
  const wrong = Object.entries(bad).filter(([, s]) => s !== 401);
  t.ok(!wrong.length, 'No signature, a broken one, a wrong one, or a body that was changed: 401', `Not 401: ${wrong.map(([name, s]) => `${name} (${s})`).join(', ')}.${why() ? ` ${why()}` : ''}`);
  const times = { '4 minutes old': [-240, 200], '6 minutes old': [-360, 401], '6 minutes in the future': [360, 401] };
  const off = [];
  let n = 20;
  for (const [name, [s, want]] of Object.entries(times)) {
    const got = await good(`{"id":"ev${n++}","type":"x"}`, { time: now() + s });
    if (got !== want) off.push(`${name}: ${got} instead of ${want}`);
  }
  t.ok(!off.length, 'A genuine signature that is more than 5 minutes off: 401', `${off.join('; ')}. Somebody has recorded this request and sends it again.`);
  t.ok(!ids.has('ev9') && queued.length === count + 1, 'A refused request leaves nothing behind: no id, nothing in the queue', 'A stranger could mark the ids of real events as handled.');

  broken = true;
  const four = '{"id":"ev4","type":"payment.succeeded"}';
  const failed = await good(four);
  broken = false;
  t.equal([failed, released], [500, ['ev4']], 'The queue is down: 500, and the id is released', failed === 200 ? 'You said "got it", and the event is lost.' : why());
  t.equal([await good(four), queued.at(-1)?.id], [200, 'ev4'], 'So when the sender tries again, the event gets through', why());
}
