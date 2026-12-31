export default async function check(ctx, t) {
  const { MessageArea, SaveButton, useMessages } = await ctx.load('MessageArea', 'SaveButton', 'useMessages');
  let given;
  const Spy = {
    setup() {
      given = useMessages();
      return () => null;
    },
  };
  const view = await ctx.host(
    '<div class="one"><MessageArea><section><SaveButton /><Spy /></section></MessageArea></div><div class="two"><MessageArea><SaveButton /></MessageArea></div>',
    { components: { MessageArea, SaveButton, Spy } },
  );
  t.equal(view.all('button').length, 2, 'The area shows what is in its slot');
  await view.click('.one button');
  t.equal(view.texts('.one li'), ['Saved'], 'A click on Save shows the message Saved');
  t.equal(view.texts('.two li'), [], 'Another area doesn’t show it', 'The message is in both areas: is the list made once for the whole module?');
  given?.show('Sent');
  await ctx.settle();
  t.equal(view.texts('.one li'), ['Saved', 'Sent'], 'Any component below can show one');
  await ctx.attempt(() => given.messages.value.push('sneaked in'));
  await ctx.attempt(() => {
    given.messages.value = ['replaced'];
  });
  await ctx.settle();
  t.equal(view.texts('.one li'), ['Saved', 'Sent'], 'Nobody can change the list from outside', 'A component below changed messages directly.');
  const { error } = await ctx.attempt(() => ctx.render(SaveButton));
  const said = [error?.message, ...ctx.errors()].filter(Boolean);
  t.ok(said.some((m) => m.includes('useMessages needs a MessageArea above it')), 'Without an area the error says what is missing', said.length ? `The error says: ${said[0]}` : 'There was no error.');
}
