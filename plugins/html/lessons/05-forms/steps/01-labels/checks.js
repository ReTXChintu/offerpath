export default async function check(ctx, t) {
  const field = async (id, want, what) => {
    const el = await ctx.el(`#${id}`);
    if (!el) return void t.fail(`The ${what} has a label`, `Keep the field with id="${id}".`);
    const ok = el.nameFrom === 'label' && want.test(el.name);
    t.ok(ok, `The ${what} has a label`, el.nameFrom === 'label' ? `Its label says "${el.name}". ` + `It should say what the field is for.` : el.name ? `It is named by ${namedBy(el)} ("${el.name}"), not by a <label>.` : 'It has no name at all: a screen reader says only its type.');
  };
  await field('name', /full name/i, 'name field');
  await field('email', /e-?mail/i, 'email field');
  await field('password', /password/i, 'password field');
  await field('news', /newsletter/i, 'newsletter checkbox');

  const labels = await ctx.all('label');
  const ids = (await ctx.attrs('input', 'id')).filter(Boolean);
  const broken = labels.filter((l) => l.attrs.for && !ids.includes(l.attrs.for));
  t.ok(broken.length === 0, 'Every label points at a field that exists', broken.length ? `A label has for="${broken[0].attrs.for}", but no field has that id.` : '');
  const placeholder = lower(await ctx.attr('#email', 'placeholder'));
  t.ok(placeholder !== 'email', 'The placeholder is an example, not the label', 'Now that the field has a label, the placeholder "Email" only repeats it. Remove it or show an example address.');
}
