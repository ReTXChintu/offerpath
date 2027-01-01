export default async function check(ctx, t) {
  const { CandidateList } = await ctx.load('CandidateList');
  const view = await ctx.render(CandidateList);
  const rows = () => view.all('li').map((li) => [li.querySelector('b')?.textContent, li.querySelector('input')?.value]);
  t.equal(rows().map(([name]) => name), ['1. Asha', '2. Ravi', '3. Meera'], 'Three candidates, numbered');
  await view.type(view.all('input')[1], 'call back');
  const ravi = view.all('input')[1];
  await view.click(view.all('button')[0]);
  t.equal(rows(), [['1. Ravi', 'call back'], ['2. Meera', '']], 'After Asha is removed, the note is still beside Ravi');
  t.ok(view.all('input')[0] === ravi, 'Ravi’s row was kept, not made again', 'The rows were built new: does the key change every time?');
}
