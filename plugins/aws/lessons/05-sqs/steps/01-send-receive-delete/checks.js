const IN = 'op-sqs-emails';
const OUT = 'op-sqs-reports';
const EMAILS = ['asha@example.com', 'ravi@example.com', 'meera@example.com'];

export async function setup(ctx) {
  await ctx.createQueue(IN);
  await ctx.createQueue(OUT);
  for (const to of EMAILS) await ctx.send(IN, { type: 'welcome-email', to });
}

export default async function check(ctx, t) {
  const mod = await ctx.load(['main']);
  if (!mod) return;
  const run = await ctx.call('main() runs', () => mod.main());
  if (!run.ok) return;
  const left = await ctx.queueCount(IN);
  t.equal(left, 0, `${IN} is empty`, `${IN} still has ${left} message(s), visible or in flight. Did you delete each message with its ReceiptHandle?`);
  const out = await ctx.bodies(OUT);
  t.ok(out.length === 1 && out[0]?.type === 'report' && out[0]?.sent === 3, `${OUT} has one message { type: 'report', sent: 3 }`, `Expected 1 message { type: 'report', sent: 3 } in ${OUT}, found ${out.length}: ${ctx.show(out)}.`);
  const missing = EMAILS.filter((e) => !ctx.logs().some((l) => l.includes(e)));
  t.ok(missing.length === 0, 'You logged all three addresses', `Log "sending email to <address>" for each message. Not logged: ${missing.join(', ')}.`);
  t.equal(run.value, 3, 'It returns 3', `Return the number of processed messages. Expected 3, got ${ctx.show(run.value)}.`);
}
