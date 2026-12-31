export default async function check(ctx, t) {
  const all = await ctx.all('details');
  t.ok(all.length === 3, 'Three <details> elements, one per question', `The page has ${plural(all.length, '<details> element')}.`);
  t.ok(all.length > 0 && all.every((d) => d.children[0] === 'summary'), 'Each starts with its <summary>', 'The <summary> must be the first child of its <details>.');
  const questions = await ctx.texts('details > summary');
  t.ok(questions.length === 3 && questions.every((q) => q.endsWith('?')), 'The three questions are the summaries', 'Put each question in the <summary> of its own <details>.');

  const stops = (await ctx.tabOrder()).filter((el) => el.tag === 'summary');
  t.ok(stops.length === 3, 'The Tab key reaches all three questions', `The Tab key reaches ${plural(stops.length, 'question')}.`);

  t.ok(all.length > 0 && 'open' in all[0].attrs && all.slice(1).every((d) => !('open' in d.attrs)), 'Only the first one starts open', 'Give the first <details> the open attribute, and only the first.');
  const first = await ctx.el('details[open] > :not(summary)');
  const closed = await ctx.all('details:not([open]) > :not(summary)');
  t.ok(!!first && first.visible && /reviewed on its own/.test(first.text), 'Its answer is visible', 'The first answer should be inside the open <details>, after the summary.');
  t.ok(closed.length === 2 && closed.every((a) => !a.visible), 'The other two answers are hidden until opened', 'Put each answer inside its closed <details>.');

  const names = new Set(all.map((d) => d.attrs.name ?? ''));
  t.ok(all.length === 3 && names.size === 1 && !names.has(''), 'They share a name, so only one is open at a time', 'Give the three <details> the same name attribute: opening one then closes the others.');
  t.ok((await ctx.count('[onclick], [style*="display"]')) === 0, 'No onclick and no display: none left', 'Remove the onclick attributes and the inline display: none: the browser does the work now.');
}
