export default async function check(ctx, t) {
  await fits(ctx, t, PHONE);
  const chips = await ctx.boxes('.chips li', PHONE);
  const lines = distinct(chips.map((c) => c.top));
  t.ok(lines.length >= 2, 'On a phone the chips wrap onto several lines', `On a phone the chips are on ${plural(lines.length, 'line')}.`);

  const firstLine = chips.filter((c) => near(c.top, lines[0]));
  const acrossGaps = firstLine.slice(1).map((c, i) => c.left - firstLine[i].right);
  t.ok(acrossGaps.length > 0 && acrossGaps.every((g) => near(g, 8, 1)), '8px between chips on a line', `The spaces between the chips of the first line are ${acrossGaps.map(round).join(', ') || 'unknown'} px.`);
  const lineGap = lines.length >= 2 ? lines[1] - firstLine[0].bottom : null;
  t.ok(lineGap !== null && near(lineGap, 8, 1), '8px between the lines', lineGap === null ? 'There is only one line.' : `There are ${round(lineGap)} px between the first and the second line. gap sets the space between lines too.`);

  const gap = await ctx.style('.chips', ['row-gap', 'column-gap']);
  t.ok(gap['row-gap'] === '8px' && gap['column-gap'] === '8px', 'The space comes from gap on the list', `The list's gap is ${gap['row-gap']} ${gap['column-gap']}.`);
  const margins = await ctx.styles('.chips li', 'margin-right');
  t.ok(margins.every((m) => m === '0px'), 'The chips have no right margin left', 'Remove margin-right from the chips: with gap it would add to the space.');
}
