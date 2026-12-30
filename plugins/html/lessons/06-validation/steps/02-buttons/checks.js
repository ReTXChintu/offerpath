export default async function check(ctx, t) {
  const type = async (id) => {
    const el = await ctx.el(`#${id}`);
    return el ? lower(el.attrs.type || '(none)') : null;
  };
  const show = await type('show');
  const cancel = await type('cancel');
  t.ok(show === 'button', '"Show password" does not submit the form', show === null ? 'Keep the Show password button.' : `"Show password" has type ${show === '(none)' ? 'submit (the default, because it says none)' : `"${show}"`}. A click would submit the form.`);
  t.ok(cancel === 'button', '"Cancel" does not submit the form', cancel === null ? 'Keep the Cancel button.' : `"Cancel" has type ${cancel === '(none)' ? 'submit (the default, because it says none)' : `"${cancel}"`}. A click would submit the form.`);

  const draft = await ctx.el('#draft');
  t.ok(!!draft && lower(draft.attrs.type) === 'submit' && 'formnovalidate' in draft.attrs, '"Save draft" submits without validation', draft && 'formnovalidate' in draft.attrs ? 'Say type="submit" on the draft button too.' : 'A draft may be incomplete. Let this one button skip validation.');
  const create = await ctx.el('#create');
  t.ok(!!create && lower(create.attrs.type) === 'submit' && !('formnovalidate' in create.attrs), '"Create account" is the submit button, with validation', 'Give "Create account" type="submit" explicitly, and keep its validation.');

  const buttons = await ctx.all('form button');
  t.ok(buttons.every((b) => !!b.attrs.type), 'Every button in the form says its type', 'A button still has no type attribute.');
  t.ok(buttons.filter((b) => lower(b.attrs.type) === 'submit').length === 2, 'Exactly two buttons can submit', 'Only "Save draft" and "Create account" should be able to submit.');
  t.ok((await ctx.count('button[type="reset"], input[type="reset"]')) === 0, 'The reset button is gone', 'Remove the "Clear form" button: it throws away everything the user typed.');
}
