export default async function check(ctx, t) {
  const { CompanyPage } = await ctx.load('CompanyPage');
  const http = ctx.http();
  const view = await ctx.render(CompanyPage);
  t.equal(view.text(), 'Loading…', 'Until the answer comes it says Loading…');
  // Answer everything that is asked, also what is only asked after the first answer.
  for (let i = 0; i < 6 && http.open().length; i++)
    for (const r of http.open()) await http.reply(r, { name: 'Orbit', city: 'Pune', jobs: 12 });
  t.equal([view.text('h1'), view.text('p')], ['Orbit', 'Pune: 12 jobs'], 'Then it shows the company');
  const n = http.all().length;
  t.equal(n, 1, 'The company was asked for once', `${n} requests were sent for one company.`);
}
