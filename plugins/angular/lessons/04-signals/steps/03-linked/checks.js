export default async function check(ctx, t) {
  const { CityPicker } = await ctx.load('CityPicker');
  const view = await ctx.render(CityPicker);
  t.equal(view.text('p'), 'India: Pune', 'It starts with the first city');
  await view.click(view.all('button')[1]);
  t.equal(view.text('p'), 'India: Bengaluru', 'A button chooses a city');
  view.component.country.set('Germany');
  const atOnce = view.component.city();
  t.equal(atOnce, 'Berlin', 'Right after the change of country, the city is one of that country', `country() is Germany, and in the same moment city() is still ${atOnce}.`);
  await ctx.settle();
  t.equal(view.text('p'), 'Germany: Berlin', 'The page shows the new pair');
  await view.click(view.all('button')[2]);
  view.component.country.set('India');
  await ctx.settle();
  t.equal(view.text('p'), 'India: Remote', 'A city that both countries have stays chosen');
}
