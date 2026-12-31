export default async function check(ctx, t) {
  const bar = await ctx.box('.top');
  const card = await ctx.box('.card');
  const heading = await ctx.box('.card h2');
  t.ok(near(card.top, bar.bottom), 'The card touches the bar', `There is a ${round(card.top - bar.bottom)} px gap between the bar and the card: the heading's margin escaped through the card's top edge.`);
  t.ok(heading.top - card.top >= 31, 'The 32px above the heading are inside the card', `The heading starts ${round(heading.top - card.top)} px below the card's top edge. Its margin should be inside the card.`);
  t.ok((await ctx.style('.card h2', 'margin-top')) === '32px', 'The heading keeps its 32px margin', 'Don\'t change the heading\'s margin. The card has to contain it.');
  const overflow = await ctx.style('.card', ['overflow-x', 'overflow-y']);
  t.ok(overflow['overflow-x'] === 'visible' && overflow['overflow-y'] === 'visible', 'Nothing is clipped: no overflow trick', 'overflow would clip shadows and outlines that stick out of the card. There is a display value made for this.');
}
