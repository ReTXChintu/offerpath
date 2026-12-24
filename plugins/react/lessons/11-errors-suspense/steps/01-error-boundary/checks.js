let broken = true;
function Widget() {
  if (broken) throw new Error('Kaboom');
  return <p>Widget is fine</p>;
}

export default async function check(ctx, t) {
  const { default: ErrorBoundary } = await ctx.load();
  const { render, screen } = ctx.rtl;
  const errors = [];
  let escaped = null;
  try {
    render(
    <main>
      <p>The rest of the page</p>
      <ErrorBoundary onError={(e) => errors.push(e?.message)}>
        <Widget />
      </ErrorBoundary>
    </main>,
    );
  } catch (e) {
    escaped = e;
  }
  if (escaped)
    return t.fail('A crashing child shows the fallback', `The error "${escaped.message}" escaped the boundary, so React unmounted the whole tree. Add the static getDerivedStateFromError method.`);
  const alert = screen.queryByRole('alert');
  t.ok(alert, 'A crashing child shows the fallback', 'No role="alert" fallback appeared. Without getDerivedStateFromError the error is not caught and React unmounts the whole tree.');
  if (!alert) return;
  t.ok(/Something went wrong: Kaboom/.test(alert.textContent), 'The fallback shows the error message', `The fallback says ${JSON.stringify(alert.textContent)}.`);
  t.ok(screen.queryByText('The rest of the page'), 'The rest of the page stays on screen');
  t.equal(errors, ['Kaboom'], 'onError is called once with the error', errors.length === 0 ? 'onError was not called. Call it from componentDidCatch.' : undefined);
  broken = false;
  const retry = screen.queryByRole('button', { name: 'Try again' });
  if (!retry) return t.fail('There is a Try again button');
  await ctx.user.click(retry);
  t.ok(screen.queryByText('Widget is fine'), 'Try again renders the children again', 'After Try again the widget should render. Set the error in state back to null.');
}
