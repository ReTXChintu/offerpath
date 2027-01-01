export default async function check(ctx, t) {
  const { SkillCard } = await ctx.load('SkillCard');
  const view = await ctx.render(SkillCard);
  t.equal(view.text('h2'), 'Vue', 'The heading shows the skill');
  t.equal(view.el('a')?.getAttribute('href'), '/skills/vue', 'The link goes to the skill’s page');
  t.equal(view.text('p'), '0 years', 'It starts at 0 years');
  t.ok(view.el('.less')?.disabled, 'At 0 the minus button is disabled');
  await view.click('.more');
  t.equal(view.text('p'), '1 year', 'One click on +: 1 year, in the singular');
  t.ok(!view.el('.less')?.disabled, 'From 1 on it can be clicked');
  await view.click('.more');
  t.equal(view.el('article')?.className, 'card', 'At 2 years there is no extra class');
  await view.click('.more');
  t.equal([...(view.el('article')?.classList ?? [])].sort(), ['card', 'strong'], 'From 3 years on the card is card and strong');
  await view.click('.less');
  t.equal(view.text('p'), '2 years', '− takes a year away');
  t.equal(view.el('article')?.className, 'card', 'And below 3 the class is gone again');
}
