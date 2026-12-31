export default async function check(ctx, t) {
  const { AppModule, TokenService } = ctx.load('AppModule', 'TokenService', 'AuthGuard');
  const { http, get } = await ctx.app(AppModule);
  const tokens = get(TokenService);
  const asha = { id: 'u1', name: 'Asha' };
  const me = (header) => (header === undefined ? http.get('/me') : http.get('/me').set('Authorization', header));
  const good = await me(`Bearer ${tokens.sign(asha)}`);
  t.status(good, 200, 'A valid token gets in');
  t.equal(good.body, { user: asha }, 'The handler receives the user');
  t.status(await me(undefined), 401, 'No header: 401');
  t.status(await me(`Basic ${tokens.sign(asha)}`), 401, 'Another scheme: 401');
  t.status(await me('Bearer'), 401, 'Bearer without a token: 401');
  t.status(await me('Bearer nonsense.x'), 401, 'A made-up token: 401', 'verify throws for a bad token; the client should still get a 401.');
  t.status(await me(`Bearer ${tokens.sign(asha, -1)}`), 401, 'An expired token: 401');
}
