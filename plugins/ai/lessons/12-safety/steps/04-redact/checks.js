export default async function check(ctx, t) {
  const mod = await ctx.load(['redact']);
  if (!mod) return;
  const run = (text) => mod.redact(text);
  const out = (text) => run(text)?.text;

  t.equal(out('Write to asha.rao+shop@acme.example, please.'), 'Write to [EMAIL_1], please.', 'An email address becomes a placeholder, and the comma after it stays');
  t.equal(out('From ben@globex.example to asha@acme.example (cc ben@globex.example).'), 'From [EMAIL_1] to [EMAIL_2] (cc [EMAIL_1]).', 'Two addresses, one of them twice: the same value has the same placeholder', 'Otherwise the model thinks that they are three people.');
  t.equal(out('Asha@Acme.example is asha@acme.example.'), '[EMAIL_1] is [EMAIL_1].', 'Upper and lower case make no difference');
  t.equal([out('Card 4111 1111 1111 1111, thanks'), out('Card 5555-5555-5555-4444.'), out('Card 378282246310005')], ['Card [CARD_1], thanks', 'Card [CARD_1].', 'Card [CARD_1]'], 'Card numbers with spaces, with hyphens and without either');
  t.equal(out('4111111111111111 and 4111 1111 1111 1111 and 5555555555554444'), '[CARD_1] and [CARD_1] and [CARD_2]', 'The same card written in two ways is one card');
  t.equal(out('Order 1234567890123456, invoice INV-118, call 020 1234 5678.'), 'Order 1234567890123456, invoice INV-118, call 020 1234 5678.', 'An order number that is no card number stays, and so do short numbers');
  t.equal(out('Nothing to hide.'), 'Nothing to hide.', 'A text without personal data is unchanged');

  const r = run('I am Asha@acme.example, my card 4111 1111 1111 1111 was charged twice.');
  t.equal(r?.restore?.('Dear customer, we wrote to [EMAIL_1]. [CARD_1] was refunded. [EMAIL_1]!'), 'Dear customer, we wrote to Asha@acme.example. 4111 1111 1111 1111 was refunded. Asha@acme.example!', 'restore puts the values back as they were written, everywhere');
  t.equal(r?.restore?.('See [EMAIL_7] and [1].'), 'See [EMAIL_7] and [1].', 'A placeholder that the model invented stays, and so does a citation');
  const twelve = Array.from({ length: 12 }, (_, i) => `u${i + 1}@a.example`);
  const many = run(twelve.join(' '));
  t.equal(many?.restore?.('[EMAIL_12] [EMAIL_1] [EMAIL_10]'), 'u12@a.example u1@a.example u10@a.example', 'With 12 addresses, [EMAIL_1] and [EMAIL_12] are not mixed up');
  const other = run('ben@globex.example');
  t.equal([other?.text, r?.restore?.('[EMAIL_1]')], ['[EMAIL_1]', 'Asha@acme.example'], 'Two texts don’t share their values: each call starts new', 'If the values are shared between requests, one customer’s address ends up in another customer’s answer.');

  const m = await ctx.model();
  m.reply('We will write to [EMAIL_1].');
  const reply = await ctx.until(m.llm.chat({ messages: [{ role: 'user', content: r?.text ?? '' }] }));
  t.ok(!m.requests[0]?.text.includes('acme.example') && r?.restore?.(reply.value?.text) === 'We will write to Asha@acme.example.', 'The model never saw the address, and the customer’s answer has it');
}
