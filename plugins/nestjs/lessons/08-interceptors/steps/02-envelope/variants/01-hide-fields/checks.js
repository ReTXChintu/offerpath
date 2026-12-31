export default async function check(ctx, t) {
  const { AppModule, users } = ctx.load('AppModule', 'users');
  const { http } = await ctx.app(AppModule);
  t.equal((await http.get('/users/first')).body, { id: 1, name: 'Asha' }, 'One user comes without the secrets');
  t.equal(
    (await http.get('/users')).body,
    [{ id: 1, name: 'Asha' }, { id: 2, name: 'Ravi' }],
    'Every user in a list comes without them',
  );
  t.equal((await http.get('/users/count')).text, '2 users', 'A text passes unchanged');
  t.equal(users[0], { id: 1, name: 'Asha', passwordHash: 'x1', resetToken: 'r1' }, 'The stored object keeps its fields', 'The interceptor deleted the fields from the stored object. Build a new object instead.');
}
