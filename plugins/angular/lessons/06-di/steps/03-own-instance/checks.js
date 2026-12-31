export default async function check(ctx, t) {
  const { Letters } = await ctx.load('Letters');
  const view = await ctx.render(Letters);
  const texts = () => [view.el('.cover input').value, view.el('.thanks input').value];
  await view.type('.cover input', 'Dear Orbit');
  t.equal(texts(), ['Dear Orbit', ''], 'Writing in one editor leaves the other alone', 'The text shows up in both editors: they share one History.');
  await view.type('.thanks input', 'Thank you');
  await view.click('.cover button');
  t.equal(texts(), ['', 'Thank you'], 'Undo takes back this editor’s text only', `After Undo in the first editor the two hold ${JSON.stringify(texts())}. Does the button use the History of the editor around it?`);
}
