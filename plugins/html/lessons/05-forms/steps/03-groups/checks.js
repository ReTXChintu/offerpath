export default async function check(ctx, t) {
  const groups = await ctx.all('fieldset');
  const named = (re) => groups.find((g) => g.role === 'group' && re.test(g.name) && g.nameFrom === 'legend');
  t.ok(groups.length === 2, 'Two groups, one per question', `The form has ${plural(groups.length, 'fieldset')}. Each of the two questions gets its own.`);
  t.ok(!!named(/where do you want to work/i), 'The radios\' group is called "Where do you want to work?"', 'A screen reader does not hear the question with the radios. Make it the <legend> of their <fieldset>.');
  t.ok(!!named(/which skills/i), 'The checkboxes\' group is called "Which skills do you have?"', 'Make the second question the <legend> of the checkboxes\' <fieldset>.');
  t.ok(groups.every((g) => g.children[0] === 'legend'), 'Each legend is the first thing in its group', 'The <legend> must be the first child of its <fieldset>.');

  const radios = await ctx.all('fieldset input[type="radio"]');
  const names = new Set(radios.map((r) => r.attrs.name));
  t.ok(radios.length === 3 && names.size === 1, 'The three radios share one name, so only one can be chosen', radios.length === 3 ? `The radios have ${names.size} different names (${quoted([...names])}), so all of them can be selected at once.` : 'Keep the three radios, inside their fieldset.');
  t.ok(new Set(radios.map((r) => r.attrs.value)).size === 3, 'Each radio keeps its own value', 'Keep the three different value attributes: the value is what the form sends.');
  t.equal(radios.map((r) => r.name), ['Remote', 'Hybrid', 'Office'], 'Each radio has its own label', 'A radio has no label yet. Wrap each one and its text in a <label>.');

  const boxes = await ctx.all('fieldset input[type="checkbox"]');
  t.equal(boxes.map((b) => b.name), ['React', 'Node.js', 'SQL'], 'Each checkbox has its own label', 'A checkbox has no label yet. Wrap each one and its text in a <label>.');

  const notice = await ctx.el('#notice');
  t.ok(!!notice && notice.nameFrom === 'label' && /notice period/i.test(notice.name), 'The select is called "Notice period"', notice && notice.name ? `The select is called "${notice.name}".` : 'The select has no label: a screen reader says only "combo box".');
  t.ok((await ctx.count('form > p')) <= 1, 'The questions are no longer loose paragraphs', 'Remove the paragraphs that held the questions and the controls.');
}
