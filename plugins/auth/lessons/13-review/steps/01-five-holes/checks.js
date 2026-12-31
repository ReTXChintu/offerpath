export default async function check(ctx, t) {
  const mod = await ctx.load(['createApp']);
  if (!mod) return;
  const db = await ctx.sqlite(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT UNIQUE, role TEXT);
    INSERT INTO users VALUES (1, 'asha@example.test', 'member'), (2, 'ravi@example.test', 'admin');
    CREATE TABLE notes (id INTEGER PRIMARY KEY, owner_id INTEGER, tag TEXT, text TEXT);
    INSERT INTO notes VALUES (1, 1, 'home', 'buy milk'), (2, 2, 'home', 'the salary list'), (3, 1, 'work', 'call the bank'), (4, 1, 'mum''s', 'birthday');
  `);
  const { http } = await ctx.serve(mod.createApp({ db, sessions: new Map([['asha', { id: 1 }], ['ravi', { id: 2 }]]) }));
  const asha = (path) => http.get(path).set('Authorization', 'Bearer asha');
  const texts = (res) => (Array.isArray(res.body) ? res.body.map((n) => n.text) : res.body);

  const made = await http.post('/signup').send({ email: 'meera@example.test' });
  t.equal([made.status, made.body], [201, { id: 3, email: 'meera@example.test', role: 'member' }], 'Signing up works as before');
  t.equal([texts(await asha('/notes?tag=home')), (await asha('/notes/1')).body.text, (await http.get('/notes?tag=home')).status], [['buy milk'], 'buy milk', 401], 'Reading one’s own notes works as before');
  t.equal([(await asha('/continue?to=/notes%3Ftag=home')).headers.location, (await asha('/continue')).headers.location], ['/notes?tag=home', '/'], 'Continuing to a page of the site works as before');

  // The labels say what the attacker does; the messages say what came of it.
  const boss = await http.post('/signup').send({ email: 'mallory@example.test', role: 'admin' });
  const role = db.prepare('SELECT role FROM users WHERE email = ?').get('mallory@example.test')?.role;
  t.ok(role === 'member' && boss.body?.role === 'member', 'Attack 1: somebody signs up as an admin', `The new user has the role ${ctx.show(role ?? boss.body?.role)}.`);

  const all = await asha(`/notes?tag=${encodeURIComponent("x' OR '1'='1")}`);
  const union = await asha(`/notes?tag=${encodeURIComponent("x' UNION SELECT id, role, email FROM users --")}`);
  t.ok(all.status === 200 && union.status === 200 && !texts(all).length && !texts(union).length && texts(await asha("/notes?tag=mum's"))?.[0] === 'birthday', 'Attack 2: a tag with a quote in it', texts(union)?.length ? `The tag became a part of the SQL, and it read the user table: ${ctx.show(texts(union))}.` : 'The tag became a part of the SQL.');

  const foreign = await asha('/notes/2');
  t.ok(foreign.status === 404, 'Attack 3: Asha counts up the id in the address', `She reads Ravi’s note: ${ctx.show(foreign.body?.text)}.`);

  const leads = [];
  for (const to of ['//evil.test', '/\\evil.test', '/\t/evil.test', '/.//evil.test', 'https://evil.test']) {
    const { location } = (await asha(`/continue?to=${encodeURIComponent(to)}`)).headers;
    if (new URL(location ?? '/', 'https://notes.test').host !== 'notes.test') leads.push(to);
  }
  t.ok(!leads.length, 'Attack 4: a link that starts on this site and ends on another', `${ctx.show(leads[0])} leads away.`);

  const twice = await http.post('/signup').send({ email: 'asha@example.test' });
  t.ok(twice.status >= 400 && !/UNIQUE|users\.|main\.mjs|stack|node:/i.test(twice.text), 'Attack 5: make it fail, and read what it says', `The answer tells about the inside: ${ctx.show(twice.text)}`);
}
