export default async function check(ctx, t) {
  const code = loadOrFail(ctx, t, ctx.files['component.js'], ['buttonClass']);
  if (!code) return;
  const props = ['background-color', 'color', 'font-weight', 'font-size', 'line-height', 'border-top-left-radius', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left'];
  const design = {};
  const ids = ['primary-md', 'primary-sm', 'danger-md', 'danger-sm'];
  for (const id of ids) design[id] = await ctx.style(`#${id}`, props);
  const compare = async (id, classes, label) => {
    if (typeof classes !== 'string') return t.fail(label, `buttonClass returns ${JSON.stringify(classes)}, not a string.`);
    await ctx.setAttr(`#${id}`, 'class', classes);
    const got = await ctx.style(`#${id}`, props);
    const wrong = props.filter((p) => (/color/.test(p) ? !sameColour(got[p], design[id][p]) : got[p] !== design[id][p]));
    return t.ok(!wrong.length, label, `With "${classes}": ${wrong.map((p) => `${p} is ${got[p]}, the design has ${design[id][p]}`).join('; ')}.`);
  };
  for (const id of ids) {
    const [variant, size] = id.split('-');
    await compare(id, code.buttonClass({ variant, size }), `${variant}, ${size} matches the design`);
  }
  await compare('primary-md', code.buttonClass(), 'buttonClass() is a primary button in md');
  await compare('danger-md', code.buttonClass({ variant: 'danger' }), 'Only a variant: the size is md');

  const group = (c) => (/^bg-/.test(c) ? 'background' : /^text-(?:xs|sm|base|lg|\d?xl|\[\d)/.test(c) ? 'font-size' : /^text-/.test(c) ? 'color' : /^p-/.test(c) ? 'padding' : /^px-/.test(c) ? 'padding-x' : /^py-/.test(c) ? 'padding-y' : /^rounded/.test(c) ? 'radius' : /^font-/.test(c) ? 'font-weight' : c);
  const clashes = [];
  for (const id of ids) {
    const [variant, size] = id.split('-');
    const seen = {};
    for (const c of code.buttonClass({ variant, size }).split(/\s+/).filter(Boolean)) {
      const g = group(c);
      if (seen[g]) clashes.push(`${seen[g]} and ${c} (${id})`);
      seen[g] = c;
    }
  }
  t.ok(!clashes.length, 'No two classes for one property', `Both on one button: ${[...new Set(clashes)].join(', ')}.`);

  await ctx.setAttr('#primary-md', 'class', code.buttonClass({ className: 'mt-6' }));
  t.ok((await ctx.style('#primary-md', 'margin-top')) === '24px', 'className is added, here with a margin', 'With className "mt-6" the button has no margin of 1.5rem.');
  t.ok(!/undefined|null|false/.test(code.buttonClass()), 'No "undefined" in the classes', `buttonClass() returns "${code.buttonClass()}".`);
}
