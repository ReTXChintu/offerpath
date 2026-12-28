export default async function check(ctx, t) {
  const mod = loadOrFail(ctx, t, ['createStatus']);
  if (!mod) return;
  const made = attempt(() => mod.createStatus(['asha']));
  if (made.error) return t.fail('createStatus runs', `It threw: ${describeError(made.error)}`);
  const one = made.value;
  eq(t, one.overall(), 'sent', 'A new message starts as sent');
  one.mark('asha', 'read');
  one.mark('asha', 'delivered');
  eq(t, one.overall(), 'read', 'A late "delivered" after "read" does not go backwards', 'Receipts can arrive out of order. Only move a status forward.');

  const group = mod.createStatus(['asha', 'ravi', 'meera']);
  group.mark('asha', 'read');
  eq(t, group.overall(), 'sent', 'In a group, one reader is not enough: still sent', 'Show the lowest status among all recipients.');
  group.mark('ravi', 'delivered');
  group.mark('meera', 'delivered');
  eq(t, group.overall(), 'delivered', 'Everyone has it: delivered');
  group.mark('ravi', 'read');
  group.mark('stranger', 'sent');
  eq(t, group.overall(), 'delivered', 'Not everyone has read it yet; an unknown user changes nothing');
  group.mark('meera', 'read');
  eq(t, group.overall(), 'read', 'Everyone has read it: read');
}
