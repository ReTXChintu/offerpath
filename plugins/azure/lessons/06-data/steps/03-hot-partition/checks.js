import { randomUUID } from 'node:crypto';

const WRITE = 5.5;
const LIMIT = 10_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['partitionKeyOf', 'keysFor']);
  if (!mod) return;
  const reading = (deviceId, at, id = randomUUID()) => ({ id, deviceId, at, value: 1 });
  // One second of traffic, with ids as they come: random, and counted up.
  const second = (make) => [
    ...Array.from({ length: 6000 }, (_, i) => reading('gateway-1', '2026-01-05T09:30:00.000Z', make(i))),
    ...Array.from({ length: 300 }, (_, i) => reading(`sensor-${i}`, '2026-01-05T09:30:00.000Z')),
  ];
  const sample = second(() => randomUUID());
  const keyed = await ctx.attempt(() => sample.map((r) => mod.partitionKeyOf(r)));
  if (!ctx.finished(t, keyed, 'partitionKeyOf gives a key')) return;
  if (!t.ok(keyed.value.every((k) => typeof k === 'string' && k), 'partitionKeyOf gives a text', `It gave ${ctx.show(keyed.value[0])}.`)) return;
  t.equal(mod.partitionKeyOf(sample[0]), mod.partitionKeyOf({ ...sample[0], value: 2 }), 'The same reading always gets the same key', 'Two calls for the same id gave two keys. A random bucket can’t be worked out again.');

  for (const [name, list] of [['random ids', sample], ['ids that count up', second((i) => `r-${100000 + i}`)]]) {
    const load = new Map();
    for (const r of list) load.set(mod.partitionKeyOf(r), (load.get(mod.partitionKeyOf(r)) ?? 0) + WRITE);
    const [key, top] = [...load].sort((a, b) => b[1] - a[1])[0];
    t.ok(top <= LIMIT, `In the busiest second no partition gets more than 10,000 RU (${name})`, `The partition ${ctx.show(key)} gets ${Math.round(top).toLocaleString('en')} RU in one second. Most of these writes would be answered with 429.`);
  }

  const homes = new Map();
  for (const deviceId of ['gateway-1', 'gateway-10', 'sensor-1'])
    for (const day of ['2026-01-05', '2026-01-06'])
      for (let i = 0; i < 300; i++) {
        const k = mod.partitionKeyOf(reading(deviceId, `${day}T${String(i % 24).padStart(2, '0')}:00:00.000Z`));
        homes.set(k, (homes.get(k) ?? new Set()).add(`${deviceId} on ${day}`));
      }
  const mixed = [...homes].find(([, set]) => set.size > 1);
  t.ok(!mixed, 'A partition holds one device and one day', mixed && `The partition ${ctx.show(mixed[0])} holds ${[...mixed[1]].join(' and ')}. It grows until it reaches 20 GB.`);

  const keys = await ctx.attempt(() => mod.keysFor('gateway-1', '2026-01-05'));
  if (!ctx.finished(t, keys, 'keysFor gives the keys')) return;
  if (!t.ok(Array.isArray(keys.value) && new Set(keys.value).size === keys.value.length, 'keysFor gives a list of different keys', `It gave ${ctx.show(keys.value)}.`)) return;
  const lost = sample.filter((r) => r.deviceId === 'gateway-1' && !keys.value.includes(mod.partitionKeyOf(r))).length;
  t.equal(lost, 0, 'With keysFor, every reading of the day is found', `${lost} of 6,000 readings are in partitions that keysFor doesn’t name.`);
  t.ok(keys.value.length <= 10, 'A read asks at most 10 partitions', `It asks ${keys.value.length}. Each one is a query of its own.`);
  const foreign = keys.value.find((k) => [...(homes.get(k) ?? [])].some((x) => x !== 'gateway-1 on 2026-01-05'));
  t.ok(!foreign, 'And none that belongs to another device or day', `${ctx.show(foreign)} is not a partition of gateway-1 on 2026-01-05.`);
}
