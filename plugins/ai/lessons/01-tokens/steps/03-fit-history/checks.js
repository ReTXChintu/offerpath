// One token per character, so that the numbers are easy to read.
const count = (text) => text.length;
const text = (n, name) => name.padEnd(n, '.');
const say = (role, n, name) => ({ role, content: text(n, name) });

export default async function check(ctx, t) {
  const mod = await ctx.load(['fitHistory']);
  if (!mod) return;
  const chat = [
    say('system', 20, 'rules'),
    say('user', 10, 'q1'), say('assistant', 30, 'a1'),
    say('user', 10, 'q2'), say('assistant', 20, 'a2'),
    say('user', 10, 'q3'), say('assistant', 20, 'a3'),
    say('user', 10, 'q4'),
  ];
  const before = structuredClone(chat);
  const names = (list) => list?.map?.((m) => m.content.replaceAll('.', '')) ?? list;
  const fit = (messages, window, reply) => names(mod.fitHistory(messages, { window, reply, count }));

  t.equal(fit(chat, 1000, 100), ['rules', 'q1', 'a1', 'q2', 'a2', 'q3', 'a3', 'q4'], 'When everything fits, everything stays, in the old order');
  t.equal(fit(chat, 100, 10), ['rules', 'q2', 'a2', 'q3', 'a3', 'q4'], 'Window 100, 10 for the answer: the oldest turn goes, and the rules stay');
  t.equal(fit(chat, 100, 11), ['rules', 'q3', 'a3', 'q4'], 'One token more for the answer: one more turn goes (the limit is window − reply)');
  t.equal(fit(chat, 85, 10), ['rules', 'q3', 'a3', 'q4'], 'There is room for the answer a2 but not for its question: the whole turn goes', 'Drop a question together with its answer. An answer alone at the start confuses the model.');
  t.equal(fit(chat, 40, 10), ['rules', 'q4'], 'Only the rules and the new question fit: both stay');

  const gap = [say('system', 10, 'rules'), say('user', 5, 'q1'), say('assistant', 5, 'a1'), say('user', 10, 'q2'), say('assistant', 90, 'a2'), say('user', 10, 'q3'), say('assistant', 10, 'a3'), say('user', 10, 'q4')];
  t.equal(fit(gap, 80, 10), ['rules', 'q3', 'a3', 'q4'], 'A long turn in the middle ends it: no older turn is kept behind the gap', 'Stop at the first turn that does not fit. A conversation with a hole in it makes no sense to the model.');

  const tools = [say('system', 10, 'rules'), say('user', 10, 'q1'), say('assistant', 10, 'call'), say('tool', 10, 'result'), say('assistant', 10, 'a1'), say('user', 10, 'q2')];
  t.equal(fit(tools, 55, 0), ['rules', 'q2'], 'A turn with a tool call goes as a whole');

  let error;
  try {
    mod.fitHistory(chat, { window: 40, reply: 20, count });
  } catch (e) {
    error = e;
  }
  t.equal(error?.code, 'TOO_LONG', 'The rules and the question alone are too long: an error with the code TOO_LONG', error ? `It threw: ${ctx.describe(error)}` : 'It threw nothing. The API would refuse this request.');
  t.equal(chat, before, 'The list it was given is unchanged');
}
