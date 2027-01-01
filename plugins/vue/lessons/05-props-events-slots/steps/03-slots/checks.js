export default async function check(ctx, t) {
  const { InfoCard } = await ctx.load('InfoCard');
  const bare = await ctx.host('<InfoCard><p>{{ text }}</p></InfoCard>', { components: { InfoCard }, state: { text: 'Hello' } });
  t.equal(bare.text('.body p'), 'Hello', 'The default slot is in the body');
  t.equal(bare.text('h2'), 'Untitled', 'Without a title it says Untitled');
  t.ok(!bare.el('footer'), 'Without actions there is no footer', 'There is an empty <footer> on the page.');
  bare.state.text = 'Changed';
  await ctx.settle();
  t.equal(bare.text('.body p'), 'Changed', 'The content follows the parent’s state');

  const full = await ctx.host(
    `<InfoCard>
      <template #title>Orbit</template>
      <p>120 people</p>
      <template #actions><button type="button" @click="n++">Follow {{ n }}</button></template>
    </InfoCard>`,
    { components: { InfoCard }, state: { n: 0 } },
  );
  t.equal([full.text('h2'), full.text('.body')], ['Orbit', '120 people'], 'A given title replaces the fallback');
  t.ok(full.el('footer button'), 'The actions are in the footer');
  if (!full.el('footer button')) return;
  await full.click('footer button');
  t.equal(full.text('footer'), 'Follow 1', 'And their clicks belong to the parent');
}
