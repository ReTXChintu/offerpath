export default async function check(ctx, t) {
  const field = async (id, what, type, auto) => {
    const el = await ctx.el(`#${id}`);
    if (!el) {
      t.fail(`${what}: type="${type}"`, `Keep the field with id="${id}".`);
      return null;
    }
    const got = lower(el.attrs.type || 'text');
    t.ok(got === type, `${what}: type="${type}"`, `The ${what} field is type="${got}". Which type is made for it?`);
    if (auto) {
      const value = tokens(el.attrs.autocomplete);
      t.ok(value.includes(auto), `${what}: autofilled as ${auto}`, value.length ? `Its autocomplete is "${value.join(' ')}". The word for this field is "${auto}".` : `The ${what} field has no autocomplete, so the browser cannot fill it in.`);
    }
    return el;
  };
  await field('name', 'Full name', 'text', 'name');
  await field('email', 'Email', 'email', 'email');
  await field('phone', 'Phone', 'tel', 'tel');
  await field('site', 'Portfolio', 'url', 'url');
  const years = await field('years', 'Years of experience', 'number');
  t.ok(!!years && years.attrs.min === '0' && years.attrs.max === '50', 'Years of experience: from 0 to 50', 'Limit the number with min="0" and max="50".');
  await field('born', 'Date of birth', 'date', 'bday');
  await field('pass', 'New password', 'password', 'new-password');

  // The browser itself agrees: the right types refuse the wrong values.
  const email = await ctx.validity('#email', 'not-an-email');
  const years100 = await ctx.validity('#years', '100');
  t.ok(!!email && email.typeMismatch && !!years100 && years100.rangeOverflow, 'The browser refuses "not-an-email" and 100 years', 'With the right types and limits the browser validates these fields by itself.');
}
