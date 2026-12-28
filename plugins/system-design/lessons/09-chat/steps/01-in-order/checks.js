export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createReceiver']);
  if (!mod) return;
  const shown = [];
  const made = attempt(() => mod.createReceiver((m) => shown.push(`${m.conversationId}:${m.seq}`)));
  if (made.error) return t.fail('createReceiver runs', `It threw: ${describeError(made.error)}`);
  const r = made.value;
  const m = (c, seq) => ({ conversationId: c, seq, text: `${c} ${seq}` });

  r.receive(m('a', 1));
  r.receive(m('a', 2));
  eq(t, shown, ['a:1', 'a:2'], 'Messages in order are shown at once');

  r.receive(m('a', 4));
  eq(t, shown, ['a:1', 'a:2'], 'Message 4 waits while 3 is missing', shown.includes('a:4') ? 'Message 4 was shown before 3. Keep it until 3 has arrived.' : undefined);
  r.receive(m('a', 5));
  r.receive(m('a', 3));
  eq(t, shown, ['a:1', 'a:2', 'a:3', 'a:4', 'a:5'], 'When 3 arrives, 3, 4 and 5 are shown in order');

  shown.length = 0;
  r.receive(m('a', 2));
  r.receive(m('a', 5));
  eq(t, shown, [], 'Old duplicates (2 and 5 again) are ignored', 'A seq below the next expected one was already shown: drop it.');
  r.receive(m('a', 7));
  r.receive(m('a', 7));
  r.receive(m('a', 6));
  eq(t, shown, ['a:6', 'a:7'], 'A duplicate of a waiting message is shown only once');

  shown.length = 0;
  r.receive(m('b', 2));
  r.receive(m('c', 1));
  r.receive(m('b', 1));
  eq(t, shown, ['c:1', 'b:1', 'b:2'], 'Each conversation has its own order');
}
