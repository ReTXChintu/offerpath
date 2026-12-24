import { Component } from 'react';

class Catch extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    return this.state.error ? <p data-testid="caught">{this.state.error.message}</p> : this.props.children;
  }
}

export default async function check(ctx, t) {
  const m = await ctx.load();
  for (const name of ['AuthProvider', 'useAuth', 'UserMenu']) {
    if (typeof m[name] !== 'function') return t.fail(`${name} is exported`, `Export a function named ${name}.`);
  }
  const { render, screen } = ctx.rtl;
  render(
    <m.AuthProvider>
      <header>
        <m.UserMenu />
      </header>
    </m.AuthProvider>,
  );
  await ctx.user.click(screen.getByRole('button', { name: 'Log in as Ann' }));
  t.ok(screen.queryByText('Signed in as Ann'), 'Log in shows "Signed in as Ann"', 'After clicking "Log in as Ann" the menu should show "Signed in as Ann". Does AuthProvider keep the user in state and share it through the context?');
  const out = screen.queryByRole('button', { name: 'Log out' });
  t.ok(out, 'A Log out button appears');
  if (out) await ctx.user.click(out);
  t.ok(screen.queryByRole('button', { name: 'Log in as Ann' }), 'Log out goes back to the log in button');
  ctx.rtl.cleanup();
  function Probe() {
    m.useAuth();
    return <p>no error</p>;
  }
  render(
    <Catch>
      <Probe />
    </Catch>,
  );
  t.equal(screen.queryByTestId('caught')?.textContent, 'useAuth must be used inside AuthProvider', 'useAuth throws a clear error outside the provider', screen.queryByText('no error') ? 'useAuth returned without a provider. Throw an Error when the context value is null.' : undefined);
}
