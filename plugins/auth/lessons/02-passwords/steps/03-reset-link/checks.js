const MINUTE = 60_000;

export default async function check(ctx, t) {
  const mod = await ctx.load(['createResets']);
  if (!mod) return;
  // Predictable on purpose: a token made from Math.random() shows itself.
  Math.random = () => 0.123456789;
  const people = [
    { id: 'u1', email: 'asha@example.test' },
    { id: 'u2', email: 'ravi@example.test' },
  ];
  const world = () => {
    let rows = [];
    const w = { mails: [], set: [], ended: [], rows: () => rows };
    w.api = mod.createResets({
      users: { findByEmail: async (e) => people.find((p) => p.email === e) ?? null, setPassword: async (id, p) => void w.set.push([id, p]) },
      sessions: { endAll: async (id) => void w.ended.push(id) },
      mail: { send: async (to, text) => void w.mails.push({ to, text }) },
      resets: {
        put: async (row) => void rows.push({ ...row }),
        take: async (key) => {
          const row = rows.find((r) => r.key === key) ?? null;
          rows = rows.filter((r) => r !== row);
          return row;
        },
        removeFor: async (id) => void (rows = rows.filter((r) => r.userId !== id)),
      },
    });
    w.ask = async (email = 'asha@example.test') => {
      const answer = await w.api.request(email);
      return { answer, token: /[?&]token=([^\s&"'>]+)/.exec(w.mails.at(-1)?.text ?? '')?.[1] };
    };
    return w;
  };

  const w = world();
  const { answer, token } = await w.ask();
  if (!t.ok(w.mails.length === 1 && w.mails[0].to === 'asha@example.test' && token, 'A known user gets a mail with the link', `The mails sent: ${ctx.show(w.mails)}.`)) return;
  const stranger = await w.api.request('nobody@example.test');
  t.equal([answer, stranger, w.mails.length], [{ message: 'If the address is known, a link is on its way.' }, { message: 'If the address is known, a link is on its way.' }, 1], 'An unknown address gets the same answer, and no mail');
  const other = await w.ask('ravi@example.test');
  t.ok(token.length >= 22 && other.token !== token, 'The token can’t be guessed', other.token === token ? 'Two tokens were equal. Math.random() is predictable: use node:crypto.' : `${ctx.show(token)} is too short: use at least 16 random bytes.`);
  t.ok(w.rows().length > 0 && !JSON.stringify(w.rows()).includes(token), 'Somebody who reads the table can’t use what is in it', 'The table holds the token itself. Store something you can compute from it instead.');

  t.equal([await w.api.reset(token, 'new-password'), w.set], [true, [['u1', 'new-password']]], 'The link sets the new password');
  t.equal(w.ended, ['u1'], 'Then all sessions of that user end', 'Whoever was in the account is still in it.');
  t.equal([await w.api.reset(token, 'again'), w.set.length], [false, 1], 'The link works once');
  t.equal([await w.api.reset('made-up', 'x'), await w.api.reset(undefined, 'x')], [false, false], 'A made-up token is refused');

  const twice = world();
  const link = (await twice.ask()).token;
  const both = await Promise.all([twice.api.reset(link, 'one'), twice.api.reset(link, 'two')]);
  t.equal(both.filter((ok) => ok === true).length, 1, 'Two uses at the same moment: only one works');

  const late = world();
  const slow = (await late.ask()).token;
  ctx.clock.advance(29 * MINUTE);
  const early = world();
  const fresh = (await early.ask()).token;
  ctx.clock.advance(2 * MINUTE);
  t.equal([await late.api.reset(slow, 'x'), await early.api.reset(fresh, 'x')], [false, true], 'A link is dead after 30 minutes, not before');

  const again = world();
  const first = (await again.ask()).token;
  const second = (await again.ask()).token;
  t.equal([await again.api.reset(first, 'x'), await again.api.reset(second, 'y')], [false, true], 'A new link replaces the older one');
}
