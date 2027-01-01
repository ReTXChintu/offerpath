export default async function check(ctx, t) {
  const mod = await ctx.load(['createPrompts']);
  if (!mod) return;
  const texts = { summary: { v1: 'For a {{plan}} customer, summarise: {{text}} ({{plan}})', v2: 'Short: {{text}}' }, reply: { v1: 'Answer: {{text}}', v2: 'Reply: {{text}}' } };
  const at = (percent) => mod.createPrompts(texts, { summary: { stable: 'v1', next: 'v2', percent }, reply: { stable: 'v1', next: 'v2', percent } });
  const users = Array.from({ length: 3000 }, (_, i) => `user-${i}`);
  const chosen = (percent, name = 'summary') => { const p = at(percent); return users.filter((u) => p.versionFor(name, u) === 'v2'); };
  const threw = (fn) => { try { return { value: fn() }; } catch (e) { return { error: e }; } };

  const p = at(10);
  t.equal(p.render('summary', 'v1', { plan: 'pro', text: 'Hello' }), 'For a pro customer, summarise: Hello (pro)', 'It fills in the values, also when a key comes twice');
  t.equal(p.render('summary', 'v2', { text: 'costs $& and $1, {{plan}}', plan: 'pro' }), 'Short: costs $& and $1, {{plan}}', 'A customer’s text with "$&" or "{{plan}}" arrives exactly as it was');
  t.equal(p.render('summary', 'v1', { text: '{{plan}}', plan: 'pro' }), 'For a pro customer, summarise: {{plan}} (pro)', 'The order of the values makes no difference to that');
  const missing = threw(() => p.render('summary', 'v1', { text: 'Hello' }));
  t.ok(/plan/.test(missing.error?.message ?? ''), 'A missing value: an error that names the key', missing.error ? `The message: ${missing.error.message}` : `It gave ${ctx.show(missing.value)}. A customer would see the placeholder.`);
  t.equal(threw(() => p.render('summary', 'v1', { text: '', plan: 0 })).value, 'For a 0 customer, summarise:  (0)', 'An empty text and a 0 are values, not missing');
  t.ok(threw(() => p.render('summary', 'v9', {})).error && threw(() => p.render('nope', 'v1', {})).error && threw(() => p.versionFor('nope', 'u')).error, 'An unknown prompt or version throws');

  const ten = chosen(10);
  t.equal(chosen(10), ten, 'The same user always gets the same version', 'A user who asks twice must not jump between two behaviours.');
  t.ok(ten.length > 220 && ten.length < 380, '10 percent: about 300 of 3000 users get the new version', `${ten.length} of 3000 users got it.`);
  t.equal([chosen(0).length, chosen(100).length], [0, 3000], '0 percent is nobody, 100 percent is everybody');
  const fifty = new Set(chosen(50));
  t.ok(ten.every((u) => fifty.has(u)), 'From 10 to 50 percent: everyone who had the new version keeps it', `${ten.filter((u) => !fifty.has(u)).length} of ${ten.length} users would jump back.`);
  const both = chosen(10, 'reply').filter((u) => ten.includes(u)).length;
  t.ok(both < 100, 'Another prompt has another test group', `${both} of ${ten.length} users are in both groups. Put the name of the prompt into the hash.`);
}
