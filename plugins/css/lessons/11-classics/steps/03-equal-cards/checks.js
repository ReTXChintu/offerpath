export default async function check(ctx, t) {
  for (const view of [LAPTOP, TABLET]) {
    const cards = await ctx.boxes('.card', view);
    const buttons = await ctx.boxes('.btn', view);
    const at = `at ${view.width} px`;
    const heights = cards.map((c) => round(c.height));
    t.ok(cards.length === 3 && distinct(heights).length === 1, `The three cards are the same height ${at}`, `The cards are ${heights.join(', ')} px tall.`);
    t.ok(distinct(buttons.map((b) => b.bottom)).length === 1, `The three buttons are in a line ${at}`, `The buttons end at ${buttons.map((b) => round(b.bottom)).join(', ')} px from the top.`);
    // 16px of padding and a 1px border under each button.
    t.ok(buttons.every((b, i) => near(b.bottom, cards[i].bottom - 17)), `Each button sits at the bottom of its card ${at}`, `The first button ends ${round(cards[0].bottom - buttons[0].bottom)} px above its card's bottom edge; padding and border are 17 px.`);
    t.ok(buttons.every((b, i) => b.width < cards[i].width / 2 && near(b.width, buttons[0].width)), `The buttons keep their natural width ${at}`, `A button is ${round(buttons[0].width)} px wide in a ${round(cards[0].width)} px card: it stretched across the column.`);
  }
  t.ok(columns(await ctx.boxes('.card')) === 3, 'The cards are still three columns');
}
