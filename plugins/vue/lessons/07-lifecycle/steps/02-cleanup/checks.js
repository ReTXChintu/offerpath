export default async function check(ctx, t) {
  const { ConnectionBadge } = await ctx.load('ConnectionBadge');
  const listeners = new Set();
  const { addEventListener, removeEventListener } = window;
  const mine = (type) => type === 'online' || type === 'offline';
  window.addEventListener = (type, fn, ...rest) => {
    if (mine(type)) listeners.add(`${type}`).add(fn);
    return addEventListener.call(window, type, fn, ...rest);
  };
  const clock = ctx.clock();
  const view = await ctx.render(ConnectionBadge);
  await clock.tick(2000);
  t.equal(view.text('p'), 'Online for 2 s', 'It counts the seconds');
  const tell = async (type) => {
    window.dispatchEvent(new window.Event(type));
    await ctx.settle();
  };
  await tell('offline');
  t.equal(view.text('p'), 'Offline for 0 s', 'offline changes the text and starts again');
  await clock.tick(3000);
  t.equal(view.text('p'), 'Offline for 3 s', 'One second is one second', `After 3 seconds offline it shows "${view.text('p')}": is an older interval still counting?`);
  await tell('online');
  await tell('offline');
  await tell('online');
  t.equal(clock.waiting(), 1, 'There is one interval', `${clock.waiting()} intervals are running.`);
  let after = 0;
  let removed = 0;
  window.removeEventListener = (type, fn, ...rest) => {
    if (mine(type) && listeners.has(fn)) removed += 1;
    return removeEventListener.call(window, type, fn, ...rest);
  };
  await view.unmount();
  t.equal(clock.waiting(), 0, 'After the badge is gone no interval is left', `${clock.waiting()} intervals still run for a badge nobody sees.`);
  // A listener that is still there would start an interval again.
  await tell('offline');
  after = clock.waiting();
  t.ok(after === 0 && removed >= 2, 'And no listener', `${2 - Math.min(2, removed)} of its 2 listeners on window are still there.`);
  Object.assign(window, { addEventListener, removeEventListener });
}
