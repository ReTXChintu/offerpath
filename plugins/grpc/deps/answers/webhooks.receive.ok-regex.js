import crypto from 'node:crypto';

export const createReceiver = ({ secrets, seen, queue }) => async (req, res) => {
  const end = (code) => {
    res.statusCode = code;
    res.end();
  };
  const body = Buffer.concat(await req.toArray());
  const header = String(req.headers['x-signature'] ?? '');
  const t = /(?:^|,)t=(\d+)/.exec(header)?.[1];
  const given = [...header.matchAll(/v1=([0-9a-f]{64})(?![0-9a-f])/g)].map((m) => Buffer.from(m[1], 'hex'));
  const fresh = t !== undefined && Math.abs(Date.now() - t * 1000) <= 300_000;
  const good =
    fresh &&
    secrets.some((secret) => {
      const mac = crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${t}.`), body])).digest();
      return given.some((g) => crypto.timingSafeEqual(g, mac));
    });
  if (!good) return end(401);
  const event = JSON.parse(body);
  const isNew = await seen.claim(event.id);
  if (isNew) {
    const ok = await queue.push(event).then(
      () => true,
      () => false,
    );
    if (!ok) {
      await seen.release(event.id);
      return end(500);
    }
  }
  end(200);
};
