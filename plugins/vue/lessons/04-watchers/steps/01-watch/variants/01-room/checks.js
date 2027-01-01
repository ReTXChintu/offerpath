export default async function check(ctx, t) {
  const { ChatRoom, log, open } = await ctx.load('ChatRoom', 'log', 'open');
  const view = await ctx.render(ChatRoom, { props: { room: 'vue' } });
  t.equal([...log], ['open vue'], 'It connects to its room once');
  open.get('vue')?.('hello');
  await ctx.settle();
  t.equal(view.texts('li'), ['hello'], 'And shows its messages');
  await view.set({ room: 'react' });
  t.equal([...log], ['open vue', 'close vue', 'open react'], 'A new room: the old connection is closed, then the new one opened', `What happened: ${log.join(', ')}.`);
  t.equal(view.texts('li'), [], 'The old room’s messages are gone');
  open.get('react')?.('hi there');
  await ctx.settle();
  t.equal(view.texts('li'), ['hi there'], 'The new room’s messages arrive');
  await view.unmount();
  t.equal([...open.keys()], [], 'After the component is gone no connection is open', `Still open: ${[...open.keys()].join(', ')}.`);
}
