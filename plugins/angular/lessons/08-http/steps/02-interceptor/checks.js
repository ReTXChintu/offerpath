export default async function check(ctx, t) {
  const { authInterceptor, Session } = await ctx.load('authInterceptor', 'Session');
  const { HttpClient, withInterceptors } = ctx.ng.http;
  const http = ctx.http(withInterceptors([authInterceptor]));
  const client = ctx.inject(HttpClient);
  const session = ctx.inject(Session);
  const send = (url) => {
    const seen = {};
    client.get(url).subscribe({ next: (v) => (seen.value = v), error: (e) => (seen.error = e.status), complete: () => (seen.done = true) });
    const request = http.open().at(-1);
    return { seen, request, header: request?.request.headers.get('Authorization') ?? null };
  };
  const anonymous = send('/api/jobs');
  t.equal(anonymous.header, null, 'Without a token there is no header', `The header is "${anonymous.header}".`);
  await http.reply(anonymous.request, []);
  session.token.set('t-123');
  const own = send('/api/jobs');
  t.equal(own.header, 'Bearer t-123', 'With a token, a request to /api/ has the header');
  await http.reply(own.request, ['QA']);
  t.equal(own.seen.value, ['QA'], 'The answer reaches the caller');
  for (const url of ['https://maps.example.com/api/tiles', 'https://cdn.example.com/logo.json']) {
    const other = send(url);
    t.equal(other.header, null, `${new URL(url).host} doesn’t get the token`, `Your user's token was sent to ${url}.`);
    await http.fail(other.request, 401);
  }
  t.ok(!session.expired(), 'A 401 from another host doesn’t end our session', 'The session was ended by a 401 from somebody else’s server.');
  const broken = send('/api/jobs');
  await http.fail(broken.request, 500);
  t.equal([broken.seen.error, session.expired()], [500, false], 'A 500 only passes through');
  const late = send('/api/jobs');
  await http.fail(late.request, 401);
  t.ok(session.expired(), 'A 401 from our API ends the session', 'expire() was not called.');
  t.equal(late.seen.error, 401, 'The caller still gets the 401', late.seen.done ? 'The caller got a completed request without an error: rethrow it.' : 'The caller heard nothing of the error.');
}
