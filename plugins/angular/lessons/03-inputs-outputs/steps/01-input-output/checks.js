export default async function check(ctx, t) {
  const { ApplicationRow, ApplicationList } = await ctx.load('ApplicationRow', 'ApplicationList');
  const got = [];
  const host = await ctx.host('<app-application-row [application]="a" (archived)="heard($event)" />', {
    imports: [ApplicationRow],
    props: { a: { id: 42, company: 'Helix' }, heard: (v) => got.push(v) },
  });
  t.equal(host.text('.company'), 'Helix', 'A row shows its application’s company');
  await host.click('button');
  t.equal(got, [42], 'Archive tells the parent the id', got.length ? `The parent got ${JSON.stringify(got)}, not the id 42.` : 'The parent heard nothing after a click on Archive.');
  ctx.reset();
  const view = await ctx.render(ApplicationList);
  t.equal(view.texts('app-application-row .company'), ['Orbit', 'Gravity', 'Lumen'], 'The list renders a row for each application');
  await view.click(view.all('button')[1]);
  t.equal(view.texts('.company'), ['Orbit', 'Lumen'], 'Archiving Gravity removes that row, and only it');
}
