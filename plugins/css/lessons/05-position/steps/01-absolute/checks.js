export default async function check(ctx, t) {
  for (const view of [LAPTOP, PHONE]) {
    const cards = await ctx.boxes('.card', view);
    const badges = await ctx.boxes('.badge', view);
    // 12px from the card's padding edge, which is 1px (the border) inside its outer edge.
    const inCorner = cards.length === 2 && badges.length === 2 && cards.every((card, i) => near(badges[i].right, card.right - 13) && near(badges[i].top, card.top + 13));
    t.ok(inCorner, `Each badge is in the top right corner of its own card at ${view.width} px`, badges.length === 2 && near(badges[0].top, badges[1].top) ? 'Both badges are in the corner of the page, on top of each other: no ancestor of the badge is positioned.' : `The first badge's corner is at ${round(badges[0]?.right)}, ${round(badges[0]?.top)}; its card's is at ${round(cards[0]?.right)}, ${round(cards[0]?.top)}.`);
  }
  const badge = await ctx.style('.badge', ['position', 'top', 'right']);
  t.ok(badge.position === 'absolute' && badge.top === '12px' && badge.right === '12px', 'The badge\'s rule is unchanged', 'Leave the badge at position: absolute, top: 12px, right: 12px.');
  const cards = await ctx.boxes('.card');
  t.ok(near(cards[1].top, cards[0].bottom + 16), 'The cards did not move', 'The cards should stay where they were. position: relative alone moves nothing.');
}
