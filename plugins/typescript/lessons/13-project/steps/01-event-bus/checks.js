export default async function check(ctx, t) {
  expectNoTypeErrors(t, ctx);
  t.ok(!uses(ctx.source, /\bany\b/), 'No `any`', 'Type payloads with the event map instead of any.');
  await typeTest(ctx, t, 'Names and payloads are typed', `
const __bus = createEventBus<AppEvents>();
__bus.on('login', (p) => { const __id: number = p.userId; });
__bus.emit('message', { from: 'Asha', text: 'Hi' });
// @ts-expect-error
__bus.emit('login', { userId: 'x' });
// @ts-expect-error
__bus.emit('signup', { userId: 1 });
// @ts-expect-error
__bus.on('logout', (p) => p.userId);
`, 'createEventBus<AppEvents>() should link each event name to its payload type.');
  await typeTest(ctx, t, 'once and on return an unsubscribe function', `
const __bus2 = createEventBus<AppEvents>();
const __off1: () => void = __bus2.on('login', () => {});
const __off2: () => void = __bus2.once('login', () => {});
`);
  const mod = loadTs(ctx, t, ['createEventBus']);
  if (!mod) return;
  const bus = mod.createEventBus();
  const seen = [];
  const off = bus.on('login', (p) => seen.push(`a:${p.userId}`));
  bus.on('login', (p) => seen.push(`b:${p.userId}`));
  bus.emit('login', { userId: 1 });
  eq(t, seen, ['a:1', 'b:1'], 'emit calls every handler, in order');
  t.ok(typeof off === 'function', 'on returns an unsubscribe function', 'on should return a function that removes the handler.');
  if (typeof off !== 'function') return;
  off();
  off();
  bus.emit('login', { userId: 2 });
  eq(t, seen, ['a:1', 'b:1', 'b:2'], 'After unsubscribing, the handler is not called (twice is safe)');
  if (typeof bus.once !== 'function') {
    t.fail('once runs a handler one time', 'The bus has no once method yet.');
  } else {
    const onceSeen = [];
    bus.once('message', (p) => onceSeen.push(p.text));
    bus.on('message', (p) => onceSeen.push(`always:${p.text}`));
    bus.emit('message', { from: 'a', text: 'hi' });
    bus.emit('message', { from: 'a', text: 'again' });
    eq(t, onceSeen, ['hi', 'always:hi', 'always:again'], 'once runs a handler one time, and the others still run');
  }
  const nothing = attempt(() => bus.emit('logout', { reason: 'bye' }));
  t.ok(!nothing.error, 'Emitting an event nobody listens to is fine', `It threw: ${nothing.error && nothing.error.message}`);
}
