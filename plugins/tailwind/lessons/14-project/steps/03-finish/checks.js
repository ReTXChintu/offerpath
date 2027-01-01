export default async function check(ctx, t) {
  const visible = async (sel) => (await ctx.all(sel)).filter((e) => e.visible).length;
  const prices = async (which, label) => {
    const [m, y] = [await visible('.monthly'), await visible('.yearly')];
    const want = which === 'monthly' ? [2, 0] : [0, 2];
    t.ok(m === want[0] && y === want[1], label, `${plural(m, 'monthly price')} and ${plural(y, 'yearly price')} ${m + y === 1 ? 'is' : 'are'} visible.`);
  };
  if ((await ctx.count('.monthly')) !== 2 || (await ctx.count('.yearly')) !== 2) return t.fail('Both kinds of price are in the page', 'Keep the classes monthly and yearly on the four prices.');
  await prices('monthly', 'Monthly: only the monthly prices');
  // Checking one radio button unchecks the other, as a click does.
  await ctx.validity('#per-year', true);
  await prices('yearly', 'Yearly: only the yearly prices');
  await ctx.validity('#per-month', true);
  await prices('monthly', 'And back to monthly');
  t.ok((await ctx.count('#pricing input[type="radio"][name="billing"]')) === 2, 'Still two radio buttons', 'Keep both inputs, so the keyboard and screen readers can use them.');

  const texts = ['h1', '#intro', '#pricing label', '#pricing h2', '#pricing .monthly', '#pricing li', '#buy-solo', '#buy-team'];
  for (const theme of ['dark', 'light']) {
    await ctx.setAttr('html', 'data-theme', theme);
    for (const id of ['buy-solo', 'buy-team']) {
      const ring = await focusRing(ctx, `#${id}`);
      t.ok(ring.visible && ring.width >= 2, `${theme}: #${id} shows keyboard focus`, ring.visible ? `The indicator is only ${ring.width}px thick.` : 'There is no outline and no ring with keyboard focus.');
    }
    await ctx.force('#buy-team', null);
    const rest = await ctx.style('#buy-team', ['background-color', 'opacity', 'filter']);
    await ctx.force('#buy-team', 'hover');
    const over = await ctx.style('#buy-team', ['background-color', 'opacity', 'filter']);
    await ctx.force('#buy-team', null);
    t.ok(Object.keys(rest).some((k) => rest[k] !== over[k]), `${theme}: the Team button reacts to the mouse`, 'Hovered, its background and its opacity stay the same.');
    await readable(ctx, t, texts, `${theme}: all text reaches 4.5:1`);
  }
  const marks = (await ctx.all('#pricing li')).filter((li) => /✓/.test(li.text));
  const read = (await ctx.all('#pricing li *')).filter((e) => /✓/.test(e.text) && e.exposed);
  t.ok(marks.length === 4 && !read.length, 'The check marks are not read out', marks.length < 4 ? 'Keep the four marks visible.' : 'A screen reader still finds them.');
}
