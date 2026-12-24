export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['EventEmitter']);
  if (!mod) return;
  const e = new mod.EventEmitter();
  const seen = [];
  const a = (x) => seen.push(`a${x}`);
  const b = (x) => seen.push(`b${x}`);
  e.on('save', a);
  const unsubscribeB = e.on('save', b);
  const had = e.emit('save', 1);
  eq(t, seen, ['a1', 'b1'], 'Every listener runs, in order, with the arguments', seen.length === 1 ? 'Only one listener ran. Adding a second one must not replace the first.' : undefined);
  eq(t, had, true, 'emit returns true when someone listened');
  eq(t, e.emit('nobody'), false, 'emit returns false when nobody listened');
  e.off('save', a);
  e.emit('save', 2);
  eq(t, seen.slice(2), ['b2'], 'off removes a listener');
  t.ok(typeof unsubscribeB === 'function', 'on returns an unsubscribe function', 'on should return a function that removes the listener.');
  if (typeof unsubscribeB === 'function') { unsubscribeB(); eq(t, e.emit('save', 3), false, 'Calling it removes the listener'); }
  const once = [];
  e.once('ready', (x) => once.push(x));
  e.emit('ready', 'first');
  e.emit('ready', 'second');
  eq(t, once, ['first'], 'once runs only on the next emit');
  const never = [];
  const cb = () => never.push(1);
  e.once('done', cb);
  e.off('done', cb);
  e.emit('done');
  eq(t, never, [], 'off with the original function cancels a once listener', 'The once listener still ran after off(name, fn). Remember the original fn on the wrapper so off can find it.');
  const order = [];
  const self = () => { order.push('self'); e.off('tick', self); };
  e.on('tick', self);
  e.on('tick', () => order.push('next'));
  e.emit('tick');
  eq(t, order, ['self', 'next'], 'A listener that removes itself does not make the next one skip', 'When a listener removed itself during emit, the next listener was skipped. Loop over a copy of the list.');
}
