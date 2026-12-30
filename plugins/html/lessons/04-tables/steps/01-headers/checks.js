export default async function check(ctx, t) {
  const table = await ctx.el('table');
  if (!t.ok(!!table, 'The table is there', 'Keep the <table>.')) return;
  t.ok(table.children[0] === 'caption' && /salaries/i.test(table.name), 'The table is called "Frontend salaries in 2026"', table.children.includes('caption') ? 'The <caption> must be the first thing inside the <table>.' : 'The table has no name. Move the title into a <caption> inside the table.');
  t.ok((await ctx.count('main > p')) === 0, 'The title is no longer a paragraph above the table', 'Remove the paragraph: the caption replaces it.');

  t.ok((await ctx.count('table > thead > tr')) === 1 && (await ctx.count('table > tbody > tr')) === 3, 'One row in the head, three in the body', 'Put the first row in a <thead> and the three data rows in a <tbody>.');

  const cells = await ctx.all('th');
  const cols = cells.filter((c) => c.role === 'columnheader');
  const rows = cells.filter((c) => c.role === 'rowheader');
  t.equal(cols.map((c) => c.text), ['Level', 'Experience', 'Salary'], 'Three column headers', `A screen reader finds ${plural(cols.length, 'column header')}. Level, Experience and Salary should be <th scope="col">.`);
  t.ok(cols.length === 3 && cols.every((c) => lower(c.attrs.scope) === 'col'), 'Each says scope="col"', 'Give each column header scope="col".');
  t.equal(rows.map((c) => c.text), ['Junior', 'Mid', 'Senior'], 'Three row headers', `A screen reader finds ${plural(rows.length, 'row header')}. Junior, Mid and Senior should be <th scope="row">.`);
  t.ok((await ctx.count('table td')) === 6, 'The six values stay data cells', 'Only the headers become <th>. The six values stay <td>.');
  t.ok((await ctx.count('table b, table strong')) === 0, 'No <b> inside the table', 'Remove the <b> elements: a <th> is bold by itself.');
}
