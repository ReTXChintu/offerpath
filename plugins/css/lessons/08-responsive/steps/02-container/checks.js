export default async function check(ctx, t) {
  const direction = async (where, view) => ctx.style(`${where} .card`, 'flex-direction', view);
  const slot = async (where, view) => round((await ctx.box(`${where} .slot`, view)).width);

  t.ok((await direction('.main', LAPTOP)) === 'row', 'On a laptop, the card in the main column is a row', `The main column's slot is ${await slot('.main', LAPTOP)} px wide: its card should be a row.`);
  t.ok((await direction('.side', LAPTOP)) === 'column', 'On the same screen, the card in the 280px sidebar stays stacked', `The sidebar's slot is ${await slot('.side', LAPTOP)} px wide, but its card is a row: it is still asking about the viewport.`);
  t.ok((await direction('.main', TABLET)) === 'row' && (await direction('.side', TABLET)) === 'row', 'On a tablet both slots are wide, so both cards are rows', `At 768 px both slots are ${await slot('.main', TABLET)} px wide, enough for a row.`);
  t.ok((await direction('.main', PHONE)) === 'column' && (await direction('.side', PHONE)) === 'column', 'On a phone both cards are stacked', `At 375 px the slots are ${await slot('.main', PHONE)} px wide: too narrow for a row.`);

  t.ok((await ctx.style('.slot', 'container-type')) === 'inline-size', 'The slots are query containers', 'Declare the slots as containers with container-type: inline-size.');
  const rules = mine(await ctx.rules());
  const card = rulesFor(rules, '.card');
  t.ok(card.some((r) => r.container.length && /min-width:\s*400px/.test(r.container.join(' '))), 'The card\'s row layout is in a container query for 400px', 'Put the row layout in @container (min-width: 400px).');
  t.ok(!card.some((r) => r.media.length), 'The card has no media query left', 'Remove the card\'s media query: the container query replaces it.');
  t.ok(rulesFor(rules, '.layout').some((r) => r.media.length), 'The page layout keeps its media query');
}
