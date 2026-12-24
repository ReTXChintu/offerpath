export default async function check(ctx, t) {
  const { default: AddJobForm } = await ctx.load();
  const { render, screen, act } = ctx.rtl;
  const added = [];
  let settle = null;
  let fail = false;
  const addJob = (title) =>
    new Promise((resolve, reject) => {
      added.push(title);
      settle = () => (fail ? reject(new Error('server down')) : resolve());
    });
  render(<AddJobForm addJob={addJob} />);
  const input = screen.getByLabelText('Job title');
  await ctx.user.type(input, '   ');
  await ctx.user.click(screen.getByRole('button', { name: 'Add job' }));
  const empty = await screen.findByRole('alert', {}, { timeout: 500 }).catch(() => null);
  t.equal(empty?.textContent, 'Title is required', 'An empty title shows "Title is required"', empty ? undefined : 'No role="alert" error appeared for an empty title. Return the error from the action, and render state.error.');
  t.equal(added.length, 0, 'addJob is not called for an empty title');
  await ctx.user.clear(input);
  await ctx.user.type(input, ' Frontend Developer ');
  await ctx.user.click(screen.getByRole('button', { name: 'Add job' }));
  const pending = await screen.findByRole('button', { name: 'Adding…' }, { timeout: 500 }).catch(() => null);
  t.ok(pending, 'The button says Adding… while it runs', 'While addJob is still running, the button should say "Adding…". Use the pending flag from useActionState.');
  t.ok(pending?.disabled, 'The button is disabled while it runs');
  await act(async () => settle?.());
  t.ok(await screen.findByText('Added Frontend Developer', {}, { timeout: 500 }).catch(() => null), 'Success shows "Added Frontend Developer"');
  t.equal(added, ['Frontend Developer'], 'addJob gets the trimmed title');
  t.ok(/useActionState\(/.test(ctx.code), 'It uses useActionState', 'This step is about useActionState: let it hold the result and the pending flag.');
  fail = true;
  await ctx.user.type(screen.getByLabelText('Job title'), 'QA Engineer');
  await ctx.user.click(screen.getByRole('button', { name: /Add job|Adding…/ }));
  await act(async () => settle?.());
  const err = await screen.findByRole('alert', {}, { timeout: 500 }).catch(() => null);
  t.equal(err?.textContent, 'Could not add the job', 'A failing addJob shows "Could not add the job"');
}
