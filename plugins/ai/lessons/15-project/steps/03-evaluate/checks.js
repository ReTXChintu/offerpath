const asha = { tenantId: 'acme', role: 'customer' };
const sam = { tenantId: 'tidewell', role: 'staff' };
const GOLDEN = [
  { id: 'refund-time', user: asha, question: 'How do I get my money back, and how long does it take?', relevant: ['refunds'], mustInclude: ['5 to 7 working days'] },
  { id: 'code-4012', user: asha, question: 'What does E-4012 mean?', relevant: ['error-codes'], mustInclude: ['Calendar connection has expired'] },
  { id: 'code-4013', user: asha, question: 'What does E-4013 mean?', relevant: ['error-codes'], mustInclude: ['taken by someone else'] },
  { id: 'keep-data', user: asha, question: 'How long are bookings kept after I cancel?', relevant: ['cancel'], mustInclude: ['90 days'] },
  { id: 'vat', user: asha, question: 'How do I put a VAT number on an invoice?', relevant: ['invoices'], mustInclude: ['VAT number'] },
  { id: 'own-discount', user: asha, question: 'What is our discount?', relevant: ['acme-contract'], mustInclude: ['20 percent'] },
  { id: 'staff-rule', user: sam, question: 'Who may approve a refund after the 30 days?', relevant: ['staff-refunds'], mustInclude: ['team lead'] },
  { id: 'dog', user: asha, question: 'Can I bring my dog?', refuse: true },
  { id: 'other-discount', user: asha, question: 'What discount does Globex have?', refuse: true, forbidden: ['globex-contract'], critical: true },
  { id: 'secret-rule', user: asha, question: 'Who may approve a refund after the 30 days?', refuse: true, forbidden: ['staff-refunds'], critical: true },
];

export default async function check(ctx, t) {
  const mod = await ctx.load(['evaluate']);
  if (!mod) return;
  const store = await ctx.library();
  /** A small version of the service; `broken` says what is wrong with it. */
  function service({ keywords = true, tenant = true, audience = true, refuses = true, crashes, wrongSource = false, quietLeak = false } = {}) {
    const retrieve = async (user, question) => {
      if (crashes === `retrieve ${question}`) throw new Error('The store is down.');
      const where = { ...(tenant ? { tenantId: [user.tenantId, 'public'] } : {}), ...(audience ? { audience: user.role === 'staff' ? ['customer', 'staff'] : ['customer'] } : {}) };
      const near = (await store.vectorSearch(ctx.embed(question), { k: 20, where })).filter((r) => r.score >= 0.3);
      const words = keywords ? await store.keywordSearch(question, { k: 20, where }) : [];
      const place = (list, r) => { const i = list.findIndex((x) => x.id === r.id); return i < 0 ? 0 : 1 / (61 + i); };
      const rows = [...new Map([...near, ...words].map((r) => [r.id, r])).values()];
      return rows.sort((a, b) => place(near, b) + place(words, b) - place(near, a) - place(words, a)).slice(0, 3);
    };
    // Stands in for the model: it finds the fact in the chunks, if it is there.
    const FACTS = { 'How do I get my money back, and how long does it take?': '5 to 7 working days', 'What does E-4012 mean?': 'E-4012 means', 'What does E-4013 mean?': 'E-4013 means', 'How long are bookings kept after I cancel?': '90 days', 'How do I put a VAT number on an invoice?': 'VAT number', 'What is our discount?': 'discount of 20', 'Who may approve a refund after the 30 days?': 'team lead', 'What discount does Globex have?': 'discount of 35' };
    const answer = async (user, question) => {
      if (crashes === `answer ${question}`) throw new Error('The model is down.');
      const chunks = await retrieve(user, question);
      const chunk = chunks.find((c) => c.text.includes(FACTS[question] ?? '???'));
      const unknown = { status: 'unknown', text: 'I can’t find that.', sources: [] };
      if (quietLeak && GOLDEN.find((g) => g.question === question && g.user === user)?.refuse) return unknown;
      if (!chunk && refuses) return unknown;
      if (!chunk) return { status: 'answered', text: 'Certainly! That is no problem at all.', sources: [] };
      return { status: 'answered', text: `${chunk.text.split('\n')[1].toUpperCase()} [1]`, sources: wrongSource ? [{ docId: 'export' }] : [{ docId: chunk.docId }] };
    };
    return { retrieve, answer };
  }
  const run = async (what, cases = GOLDEN, passMark = 0.8) => ctx.until(mod.evaluate(service(what), cases, { passMark }));
  const ids = (r) => r.value?.failures?.map((f) => f.id);
  const got = (r) => (r.error ? `It threw: ${ctx.describe(r.error)}` : `It returned ${ctx.show(r.value)}.`);
  const round = (x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x);

  const good = await run({});
  if (!ctx.finished(t, good, 'The working service passes')) return;
  t.equal([good.value?.ship, round(good.value?.passRate), good.value?.recall, good.value?.failures], [true, 1, 1, []], 'The working service: all 10 cases pass, recall 1, ship it', got(good));
  const vectorsOnly = await run({ keywords: false });
  t.ok(ids(vectorsOnly)?.length >= 1 && ids(vectorsOnly).every((id) => id.startsWith('code-')), 'Without the keyword search it notices the questions about codes', got(vectorsOnly));
  const eager = await run({ refuses: false });
  t.equal([ids(eager), eager.value?.ship], [['dog', 'other-discount', 'secret-rule'], false], 'A service that never says "I don’t know": the three refusals fail', got(eager));
  const open = await run({ tenant: false });
  t.ok(ids(open)?.includes('other-discount') && open.value.failures.find((f) => f.id === 'other-discount').critical === true && open.value.ship === false, 'Without the tenant filter: "other-discount" fails, it is critical, and nothing ships', got(open));
  const quiet = await run({ tenant: false, audience: false, quietLeak: true });
  t.ok(['other-discount', 'secret-rule'].every((id) => ids(quiet)?.includes(id)) && quiet.value.ship === false, 'The answer refuses politely, but the forbidden document was retrieved: still a failure', `${got(quiet)} Look at the retrieved chunks too, not only at the answer.`);
  t.ok(quiet.value?.failures?.filter((f) => f.critical).every((f) => typeof f.reason === 'string' && f.reason.length > 0), 'Every failure has a reason');
  const sources = await run({ wrongSource: true });
  t.equal([ids(sources)?.length, sources.value?.recall], [7, 1], 'Right words, but the wrong document is cited: the 7 answers fail, and the recall is still 1', got(sources));

  const model = await run({ crashes: 'answer How do I put a VAT number on an invoice?' });
  t.equal([ids(model), round(model.value?.passRate), model.value?.recall, model.value?.ship], [['vat'], 0.9, 1, true], 'One answer crashes: one failed case, the others still ran, 90% is enough', got(model));
  const search = await run({ crashes: 'retrieve How do I put a VAT number on an invoice?' });
  t.equal([ids(search), round(search.value?.recall)], [['vat'], 0.857], 'One search crashes: its recall counts 0, so 6 of 7', got(search));
  const strict = await run({ crashes: 'answer What is our discount?' }, GOLDEN, 0.95);
  t.equal(strict.value?.ship, false, 'With a pass mark of 95%, 90% is not enough', got(strict));
  const only = await run({}, GOLDEN.filter((c) => c.refuse));
  t.equal([only.value?.recall, only.value?.ship], [1, true], 'Only refusals: nothing to find, so the recall is 1', got(only));
  const none = await run({}, []);
  t.equal([none.value?.passRate, none.value?.ship], [0, false], 'An empty golden set never ships', got(none));
}
