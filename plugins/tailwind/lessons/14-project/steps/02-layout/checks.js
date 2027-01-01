export default async function check(ctx, t) {
  const C = { page: 'rgb(11, 17, 32)', surface: 'rgb(21, 30, 50)', ink: 'rgb(241, 245, 249)', muted: 'rgb(163, 177, 198)', line: 'rgb(51, 65, 92)', accent: 'rgb(165, 180, 252)', 'on-accent': 'rgb(30, 27, 75)' };
  const is = (got, role) => sameColour(got, C[role]);
  if ((await ctx.count('#plans > article')) !== 3) return t.fail('Three plans', 'Keep the three article elements inside #plans.');

  const page = await ctx.style('#page', ['background-color', 'color']);
  t.ok(is(page['background-color'], 'page') && is(page.color, 'ink'), 'The page: background page, text ink', `It is ${page['background-color']} with ${page.color}.`);
  const pad = async (width) => px(await ctx.style('#page', 'padding-left', { width }));
  t.ok(near(await pad(375), 16) && near(await pad(767), 16) && near(await pad(768), 32), 'Page padding 1rem, from md 2rem', `It is ${await pad(375)}px at 375 px and ${await pad(768)}px at 768 px.`);

  for (const [width, want] of [[375, 1], [1023, 1], [1024, 3], [1280, 3]]) {
    const got = columns(await ctx.boxes('#plans > article', { width }));
    t.ok(got === want, `${plural(want, 'column')} at ${width} px`, `At ${width} px there ${got === 1 ? 'is' : 'are'} ${plural(got, 'column')}, not ${want}.`);
  }
  const box = async (width) => Object.fromEntries(await Promise.all(['solo', 'team', 'company'].map(async (id) => [id, await ctx.box(`#${id}`, { width })])));
  const phone = await box(375);
  const laptop = await box(1280);
  t.ok(phone.team.top < phone.solo.top && phone.solo.top < phone.company.top, 'Phone: Team first, then Solo and Company', 'On a phone the Team plan should be at the top.');
  t.ok(laptop.solo.left < laptop.team.left && laptop.team.left < laptop.company.left, 'Laptop: Solo, Team, Company', 'From lg the Team plan is in the middle.');
  const html = ctx.html;
  t.ok(html.indexOf('id="solo"') < html.indexOf('id="team"') && html.indexOf('id="team"') < html.indexOf('id="company"'), 'The order in the HTML is unchanged', 'Move the card with a class, not in the markup.');
  t.ok(near(phone.solo.top - phone.team.bottom, 24) && near(laptop.team.left - laptop.solo.right, 24), 'A gap of 1.5rem', `It is ${round(phone.solo.top - phone.team.bottom)}px on a phone and ${round(laptop.team.left - laptop.solo.right)}px on a laptop.`);

  for (const id of ['solo', 'team', 'company']) {
    const s = await ctx.style(`#${id}`, ['background-color', 'border-top-width', 'border-top-style', 'border-top-color', 'border-top-left-radius', 'padding-left', 'padding-top']);
    const team = id === 'team';
    const ok = is(s['background-color'], 'surface') && near(px(s['border-top-width']), team ? 2 : 1, 0.1) && s['border-top-style'] === 'solid' && is(s['border-top-color'], team ? 'accent' : 'line') && near(px(s['border-top-left-radius']), 16) && near(px(s['padding-left']), 24) && near(px(s['padding-top']), 24);
    t.ok(ok, team ? 'Team: surface with a 2px accent border' : `${id === 'solo' ? 'Solo' : 'Company'}: surface with a 1px line border`, `Background ${s['background-color']}, border ${s['border-top-width']} ${s['border-top-color']}, radius ${s['border-top-left-radius']}, padding ${s['padding-left']}.`);
    const price = await ctx.style(`#${id} .price`, ['font-size', 'font-weight']);
    const list = await ctx.boxes(`#${id} li`);
    const priceBox = await ctx.box(`#${id} .price`);
    t.ok(price && near(px(price['font-size']), 40) && price['font-weight'] === '700', `${id}: the price`, 'It should have the size price and weight 700. Keep its class price.');
    t.ok(near(list[1].top - list[0].bottom, 8) && near(list[0].top - priceBox.bottom, 24) && is(await ctx.style(`#${id} li`, 'color'), 'muted'), `${id}: the features`, `They start ${round(list[0].top - priceBox.bottom)}px below the price (24 wanted) with ${round(list[1].top - list[0].bottom)}px between them (8 wanted), in ${await ctx.style(`#${id} li`, 'color')} (muted is ${C.muted}).`);
  }
  const buttons = await ctx.boxes('#plans button');
  t.ok(distinct(buttons.map((b) => b.bottom)).length === 1 && near(laptop.solo.height, laptop.team.height), 'On a laptop the buttons line up at the bottom', `They end at ${buttons.map((b) => b.bottom).join(', ')}px.`);
  const inner = [laptop.solo.width - 50, laptop.team.width - 52, laptop.company.width - 50];
  t.ok(buttons.every((b, i) => near(b.width, inner[i])), 'The buttons are as wide as the card allows', `They are ${buttons.map((b) => b.width).join(', ')}px wide.`);
  const buy = await ctx.style('#buy-team', ['background-color', 'color']);
  t.ok(is(buy['background-color'], 'accent') && is(buy.color, 'on-accent'), 'The Team button: accent with on-accent', `It is ${buy['background-color']} with ${buy.color}.`);
  const other = await ctx.styles('#buy-solo, #buy-company', ['border-top-width', 'border-top-color']);
  t.ok(other.every((s) => near(px(s['border-top-width']), 1, 0.1) && is(s['border-top-color'], 'line')), 'The other buttons have a 1px line border', 'They have no border in the colour line.');
  // The same names in the other theme: a fixed colour would show here.
  await ctx.setAttr('html', 'data-theme', 'light');
  const light = [await ctx.style('#page', 'background-color'), await ctx.style('#solo', 'background-color'), await ctx.style('#buy-team', 'background-color'), await ctx.style('#solo li', 'color')];
  t.ok(['rgb(248, 250, 252)', 'rgb(255, 255, 255)', 'rgb(67, 56, 202)', 'rgb(71, 85, 105)'].every((c, i) => sameColour(light[i], c)), 'The light theme works without any extra class', 'Some colours don’t change with the theme. Use the theme’s names everywhere.');
  await fits(ctx, t, PHONE);
}
