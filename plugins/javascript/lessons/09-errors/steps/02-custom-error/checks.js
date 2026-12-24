export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['NotFoundError', 'findUser', 'loadProfile']);
  if (!mod) return;
  const { NotFoundError, findUser, loadProfile } = mod;
  const e = attempt(() => new NotFoundError('user', 7)).value;
  t.ok(e instanceof Error && e instanceof NotFoundError, 'NotFoundError is an Error', 'new NotFoundError(...) is not instanceof Error. Extend Error.');
  if (e) {
    eq(t, [e.message, e.name, e.status, e.resource, e.id], ['user 7 not found', 'NotFoundError', 404, 'user', 7], 'message, name, status, resource and id are set');
    t.ok(typeof e.stack === 'string', 'It has a stack trace');
  }
  const users = [{ id: 1, name: 'Asha', email: 'a@x.io' }];
  eq(t, attempt(() => findUser(users, 1)).value, users[0], 'findUser finds a user');
  const miss = attempt(() => findUser(users, 2)).error;
  t.ok(miss instanceof NotFoundError && miss.message === 'user 2 not found', 'findUser throws a NotFoundError when missing', `It threw ${show(miss)}. Throw an error object, not a string.`);
  eq(t, attempt(() => loadProfile(users, 1)).value, { id: 1, name: 'Asha' }, 'loadProfile returns id and name');
  const wrapped = attempt(() => loadProfile(users, 2)).error;
  t.ok(wrapped instanceof Error && wrapped.message === 'Could not load profile 2', 'loadProfile throws "Could not load profile 2"', `It threw ${show(wrapped)}.`);
  t.ok(wrapped && wrapped.cause instanceof NotFoundError, 'The original error is its cause', 'The new error has no cause. Pass the caught error in the options object.');
  const broken = attempt(() => loadProfile(null, 3)).error;
  t.ok(broken && broken.message === 'Could not load profile 3' && broken.cause instanceof TypeError, 'Any error is wrapped, not only NotFoundError');
}
