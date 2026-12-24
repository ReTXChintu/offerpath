export default async function check(ctx, t) {
  const { default: SignupForm } = await ctx.load();
  const { render, screen, fireEvent } = ctx.rtl;
  const sent = [];
  render(<SignupForm onSubmit={(v) => sent.push(v)} />);
  const email = screen.getByLabelText('Email');
  const password = screen.getByLabelText('Password');
  const button = screen.getByRole('button', { name: 'Sign up' });
  t.ok(button.disabled, 'Sign up is disabled while the fields are empty', 'The button can be clicked with empty fields. Compute disabled from the two values.');
  await ctx.user.type(email, 'ann');
  t.ok(button.disabled, 'Still disabled with only the email filled');
  await ctx.user.type(password, 'short');
  t.ok(!button.disabled, 'Enabled once both fields have text');
  let reloaded = false;
  const form = button.closest('form');
  // On the document: React's own handler on the root runs before this one.
  document.addEventListener('submit', (e) => {
    if (!e.defaultPrevented) reloaded = true;
  });
  await ctx.user.click(button);
  t.ok(!reloaded, 'Submitting does not reload the page', 'The submit event was not prevented, so a browser would reload the page. Call preventDefault in the form’s submit handler.');
  const alerts = screen.queryAllByRole('alert').map((a) => a.textContent);
  t.equal(alerts, ['Enter a valid email', 'Password must be at least 8 characters'], 'Both problems are shown, each with role="alert"');
  t.equal(sent.length, 0, 'onSubmit is not called while the form is invalid');
  await ctx.user.clear(email);
  await ctx.user.type(email, '  ann@example.com ');
  await ctx.user.clear(password);
  await ctx.user.type(password, 'longenough');
  fireEvent.submit(form);
  t.equal(sent, [{ email: 'ann@example.com', password: 'longenough' }], 'A valid form calls onSubmit once, with the email trimmed');
  t.equal(screen.queryAllByRole('alert').length, 0, 'The error messages go away when the form is valid');
}
