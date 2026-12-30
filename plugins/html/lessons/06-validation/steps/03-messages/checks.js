export default async function check(ctx, t) {
  /** The text a field's aria-describedby points at. */
  const described = async (selector) => {
    const ids = tokens(await ctx.attr(selector, 'aria-describedby'));
    const texts = [];
    for (const id of ids) texts.push(squash(await ctx.text(`[id="${id}"]`)));
    return { ids, text: texts.join(' ') };
  };

  const password = await described('#password');
  t.ok(/12 characters/i.test(password.text), 'The password hint is read with the password field', password.ids.length ? `aria-describedby="${password.ids.join(' ')}" does not lead to the hint's text. The value must be the hint's id.` : 'A screen reader user never hears "At least 12 characters". Connect the hint to the field.');

  const email = await described('#email');
  t.ok(/already registered/i.test(email.text), 'The error is read with the email field', email.ids.length ? `aria-describedby="${email.ids.join(' ')}" does not lead to the error's text. The value must be the error's id.` : 'A screen reader user never hears the error. Connect it to the email field.');
  t.ok(lower(await ctx.attr('#email', 'aria-invalid')) === 'true', 'The email field is marked as invalid', 'Mark the failed field with aria-invalid="true".');
  t.ok((await ctx.attr('#password', 'aria-invalid')) !== 'true', 'The password field is not marked as invalid', 'Only the email failed. Do not mark the password field.');

  const error = await ctx.el('.error');
  t.ok(!!error && /^error\b/i.test(error.text), 'The error says "Error:", not only red', error ? `The message reads "${error.text}". Without its colour, nothing says it is an error.` : 'Keep the error message.');
  t.ok(!!error && (error.role === 'alert' || ['polite', 'assertive'].includes(lower(error.attrs['aria-live']))), 'The error is in a live region, so it is announced', 'Give the error role="alert" so a screen reader announces it when it appears.');
  t.ok((await ctx.name('#email')) === 'Email' && (await ctx.name('#password')) === 'Password', 'The labels still name the fields', 'Keep the labels: a description is read after the name, it does not replace it.');
}
