export default async function check(ctx, t) {
  const { ContactForm } = await ctx.load('ContactForm');
  const got = [];
  const view = await ctx.render(ContactForm, { on: { saved: (v) => got.push(v) } });
  t.equal(view.el('.message').value, 'Hello', 'The message field shows the model’s text');
  t.ok(!view.el('.error'), 'A fresh form shows no error');
  await view.submit();
  t.equal([view.text('.error'), got.length], ['Enter your email', 0], 'Submitting without an email shows the message and emits nothing');
  await view.type('.email', 'asha');
  await view.blur('.email');
  t.equal(view.text('.error'), 'This is not an email address', 'A wrong address is reported');
  await view.type('.email', 'asha@example.com');
  t.ok(!view.el('.error'), 'A valid one clears the message');
  t.equal(view.component.model().email, 'asha@example.com', 'The model has what was typed');
  view.component.model.update((m) => ({ ...m, message: 'Dear team' }));
  await ctx.settle();
  t.equal(view.el('.message').value, 'Dear team', 'A change of the model shows in the field');
  await view.submit();
  await ctx.settle();
  t.equal(got, [{ email: 'asha@example.com', message: 'Dear team' }], 'A valid form emits the model');
}
