export const setup = `
CREATE TABLE our_payments (reference VARCHAR(12) NOT NULL PRIMARY KEY, amount DECIMAL(10,2) NOT NULL);
CREATE TABLE bank_payments (reference VARCHAR(12) NOT NULL PRIMARY KEY, amount DECIMAL(10,2) NOT NULL);
INSERT INTO our_payments VALUES ('P-1001', 250.00), ('P-1002', 99.50), ('P-1003', 1200.00), ('P-1005', 45.00), ('P-1007', 310.00);
INSERT INTO bank_payments VALUES ('P-1001', 250.00), ('P-1002', 95.50), ('P-1004', 780.00), ('P-1005', 45.00), ('P-1006', 60.00), ('P-1007', 310.00);`;
const expected = () => [
  { reference: 'P-1002', our_amount: '99.50', bank_amount: '95.50' },
  { reference: 'P-1003', our_amount: '1200.00', bank_amount: null },
  { reference: 'P-1004', our_amount: null, bank_amount: '780.00' },
  { reference: 'P-1006', our_amount: null, bank_amount: '60.00' },
];
export default async function check(ctx, t) {
  const run = await ctx.run();
  const query = ctx.needQuery(run);
  const refs = (run.rows ?? []).map((r) => r.reference);
  t.ok(refs.includes('P-1004') && refs.includes('P-1006'), 'Payments only the bank knows are listed', 'P-1004 and P-1006 are only in bank_payments, and your list doesn’t have them both.');
  t.ok(refs.includes('P-1003'), 'Payments only we know are listed', 'P-1003 is only in our_payments, and your list doesn’t have it.');
  t.ok(new Set(refs).size === refs.length, 'No payment appears twice', `The list has ${refs.join(', ')}.`);
  t.rows(run.rows, expected(), 'The list is complete, with both amounts, sorted by reference', { ordered: true });
  // Another night: everything agrees, except one new payment at the bank.
  await ctx.q('DELETE FROM our_payments');
  await ctx.q('DELETE FROM bank_payments');
  await ctx.q("INSERT INTO bank_payments VALUES ('P-2001', 10.00)");
  t.rows(await ctx.q(query), [{ reference: 'P-2001', our_amount: null, bank_amount: '10.00' }], 'It works on another night’s data');
}
