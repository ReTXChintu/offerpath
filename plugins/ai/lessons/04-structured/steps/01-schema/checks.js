export default async function check(ctx, t) {
  const mod = await ctx.load(['ticketSchema', 'parseTicket']);
  if (!mod) return;
  const good = { category: 'billing', urgency: 3, summary: 'Paid twice in May.', invoice: 'INV-118' };
  const parse = (text) => {
    try {
      return mod.parseTicket(text);
    } catch (e) {
      return { threw: ctx.describe(e) };
    }
  };
  const verdict = (change) => {
    const r = parse(JSON.stringify({ ...good, ...change }));
    return r?.threw ? `threw: ${r.threw}` : r?.ok;
  };

  t.equal(parse(JSON.stringify(good)), { ok: true, value: good }, 'A good ticket is accepted');
  t.equal(verdict({ invoice: null }), true, 'No invoice in the email: null is accepted', 'If the model can’t say "there is none", it invents a number.');
  t.equal([verdict({ urgency: 1 }), verdict({ urgency: 5 }), verdict({ summary: 'x'.repeat(200) })], [true, true, true], 'The borders are allowed: urgency 1 and 5, a summary of 200 characters');
  t.equal([verdict({ category: 'Billing issue' }), verdict({ category: 'refund' })], [false, false], 'A category that is not in the list is refused');
  t.equal([verdict({ urgency: 0 }), verdict({ urgency: 9 }), verdict({ urgency: 2.5 }), verdict({ urgency: 'high' })], [false, false, false, false], 'Urgency 0, 9, 2.5 and "high" are refused');
  t.equal([verdict({ summary: '' }), verdict({ summary: 'x'.repeat(201) }), verdict({ invoice: 118 })], [false, false, false], 'An empty or too long summary and an invoice as a number are refused');
  t.equal(Object.keys(good).map((k) => verdict({ [k]: undefined })), [false, false, false, false], 'Every field is required');
  t.equal(verdict({ confidence: 0.9 }), false, 'A field that nobody asked for is refused');

  t.equal(parse('```json\n' + JSON.stringify(good, null, 2) + '\n```'), { ok: true, value: good }, 'JSON inside a Markdown code fence is accepted');
  const bad = ['Sure! The category is billing.', '{"category":"billing","urg', '', 'null', '[]'].map(parse);
  t.ok(bad.every((r) => r?.ok === false && Array.isArray(r.errors) && r.errors.length && r.errors.every((e) => typeof e === 'string')), 'Prose, half a JSON, nothing, null and a list: `ok: false` with errors, and it never throws', `It gave ${ctx.show(bad.find((r) => r?.ok !== false || !r.errors?.length))}.`);
  const two = parse(JSON.stringify({ ...good, urgency: 9, category: 'refund' }));
  t.ok(two?.errors?.length >= 2 && /urgency/.test(two.errors.join()) && /category/.test(two.errors.join()), 'Two mistakes: the errors name both fields', `The errors: ${ctx.show(two?.errors)}. The next step sends them to the model.`);
}
