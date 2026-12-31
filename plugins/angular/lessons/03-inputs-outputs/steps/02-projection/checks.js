export default async function check(ctx, t) {
  const { Panel } = await ctx.load('Panel');
  const { signal } = ctx.ng.core;
  const round = signal(1);
  const view = await ctx.host(
    `<app-panel>
      <p>Round {{ round() }}</p>
      <button panel-actions type="button">Join</button>
      <b panel-title>Interview</b>
      <em>Bring questions</em>
    </app-panel>`,
    { imports: [Panel], props: { round } },
  );
  t.equal(view.text('header'), 'Interview', 'The title is in the header');
  t.equal(view.text('footer'), 'Join', 'The actions are in the footer');
  t.equal([...view.el('.body').children].map((e) => e.textContent), ['Round 1', 'Bring questions'], 'Everything else is in the body');
  round.set(2);
  await ctx.settle();
  t.equal(view.text('.body p'), 'Round 2', 'The projected text still follows the parent');
  ctx.reset();
  const bare = await ctx.host('<app-panel>Only a body</app-panel>', { imports: [Panel] });
  t.equal(bare.text('header'), 'Untitled', 'Without a title the header says Untitled');
}
