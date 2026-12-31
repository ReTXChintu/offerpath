export default async function check(ctx, t) {
  const { ChatBox } = await ctx.load('ChatBox');
  const http = ctx.http();
  const view = await ctx.render(ChatBox);
  const posts = () => http.all().filter((r) => r.request.method === 'POST');
  const gets = () => http.all().filter((r) => r.request.method === 'GET');
  await view.click('.hello');
  await view.click('.thanks');
  t.ok(!posts()[0]?.cancelled, 'The first message is not cancelled', 'Sending "Thanks" cancelled "Hello".');
  t.equal(posts().map((r) => r.request.body.text), ['Hello'], 'The second one waits for the first', 'Both are on their way at the same time, and may arrive in the wrong order.');
  if (posts()[0] && !posts()[0].cancelled) await http.reply(posts()[0], 'Hello');
  const second = http.open().find((r) => r.request.method === 'POST');
  t.equal(second?.request.body.text, 'Thanks', 'Then it is sent');
  if (second) await http.reply(second, 'Thanks');
  t.equal(view.text('p'), 'Hello | Thanks', 'Both messages are shown, in order');
  await view.click('.older');
  await view.click('.older');
  t.equal([gets().length, gets()[0]?.cancelled], [1, false], 'Two clicks on Load older are one request', `${gets().length} requests were sent.`);
  if (gets()[0] && !gets()[0].cancelled) await http.reply(gets()[0], ['Hi']);
  t.equal(view.text('p'), 'Hi | Hello | Thanks', 'The older messages come first');
  await view.click('.older');
  t.equal(gets().length, 2, 'Afterwards the button works again');
}
