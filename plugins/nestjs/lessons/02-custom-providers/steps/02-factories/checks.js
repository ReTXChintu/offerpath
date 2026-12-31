export default async function check(ctx, t) {
  const { SearchModule, SearchClient, SETTINGS, settings } = ctx.load('SearchModule', 'SearchClient', 'SETTINGS', 'settings');
  const { http, get } = await ctx.app(SearchModule);
  t.pass('The app starts');
  t.equal(get(SETTINGS), settings, 'SETTINGS is the settings object');
  t.ok(
    get(SearchClient) instanceof SearchClient,
    'SearchClient is a client, not a promise',
    'What Nest holds under SearchClient is not a SearchClient. Return the client from the factory.',
  );
  t.status(await http.get('/search?q=node'), 200, 'The first search works', 'Is the client connected before the factory returns it?');

  const broken = await ctx.attempt(() =>
    ctx.app(SearchModule, {
      quiet: true,
      override: (b) => b.overrideProvider(SETTINGS).useValue({ searchUrl: 'http://wrong' }),
    }),
  );
  t.ok(
    /Can't connect/.test(broken.error?.message ?? ''),
    'With an address that refuses the connection, the app does not start',
    broken.error
      ? `It stopped for another reason: ${broken.error.message}`
      : 'The app started although connect() failed for these SETTINGS. The factory must use the injected settings and wait for connect().',
  );
}
