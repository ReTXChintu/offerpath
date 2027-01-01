export default async function check(ctx, t) {
  const { ConnectionBadge } = await ctx.load('ConnectionBadge');
  // Every listener for the two events is wrapped, so the check sees who still hears them.
  const { addEventListener, removeEventListener } = window;
  const wrapped = new Map();
  let heard = 0;
  const mine = (type) => type === 'online' || type === 'offline';
  window.addEventListener = (type, fn, ...rest) => {
    if (!mine(type)) return addEventListener.call(window, type, fn, ...rest);
    if (!wrapped.has(fn))
      wrapped.set(fn, (event) => {
        heard += 1;
        return typeof fn === 'function' ? fn(event) : fn.handleEvent(event);
      });
    return addEventListener.call(window, type, wrapped.get(fn), ...rest);
  };
  window.removeEventListener = (type, fn, ...rest) =>
    removeEventListener.call(window, type, (mine(type) && wrapped.get(fn)) || fn, ...rest);
  const tell = async (type) => {
    window.dispatchEvent(new window.Event(type));
    await ctx.settle();
  };

  const clock = ctx.clock();
  const view = await ctx.render(ConnectionBadge);
  await clock.tick(2000);
  t.equal(view.text('p'), 'Online for 2 s', 'It counts the seconds');
  await tell('offline');
  t.equal(view.text('p'), 'Offline for 0 s', 'offline changes the text and starts again');
  await clock.tick(3000);
  t.equal(view.text('p'), 'Offline for 3 s', 'One second is one second', `After 3 seconds offline it shows "${view.text('p')}": is an older interval still counting?`);
  await tell('online');
  await tell('offline');
  await tell('online');
  t.equal(clock.waiting(), 1, 'There is one interval', `${clock.waiting()} intervals are running.`);
  await view.unmount();
  t.equal(clock.waiting(), 0, 'After the badge is gone no interval is left', `${clock.waiting()} intervals still run for a badge nobody sees.`);
  heard = 0;
  await tell('offline');
  await tell('online');
  t.equal(heard, 0, 'And no listener', `${heard} of its listeners on window still hear the events.`);
  Object.assign(window, { addEventListener, removeEventListener });
}
