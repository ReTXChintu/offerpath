export default async function check(ctx, t) {
  const template = await ctx.el('template#job-row');
  if (!t.ok(!!template, 'The row is in a <template id="job-row">', (await ctx.count('template')) ? 'Keep the id job-row on the template: the script looks for it.' : 'The page has no <template> yet.')) return;

  const inside = { template: '#job-row' };
  t.ok((await ctx.count('li.job', inside)) === 1, 'Its content holds one job row', 'Keep the <li class="job"> inside the template.');
  t.ok((await ctx.count('.job-title', inside)) === 1 && (await ctx.count('.job-place', inside)) === 1 && (await ctx.count('img.job-logo', inside)) === 1, 'The row keeps its title, place and logo');

  t.ok((await ctx.count('li.job')) === 0, 'The row is not part of the document', 'document.querySelector still finds the row, so it is live markup. Is it still in a div?');
  t.ok((await ctx.count('img')) === 0, 'Its image is not requested');
  t.ok((await ctx.count('#jobs')) === 1 && (await ctx.count('#jobs > *')) === 0, 'The list is still there, and empty');
  t.ok(!('style' in template.attrs) && (await ctx.count('[style*="display"]')) === 0, 'No inline display: none is needed', 'Remove the inline style: a template is never rendered.');
  t.ok((await ctx.count('#job-row')) === 1, 'Only one element has the id job-row', 'Two elements have the id job-row. Replace the div, don\'t wrap it.');
}
