export default async function check(ctx, t) {
  const image = 'ghcr.io/acme/invoices:1.3.0';
  const at = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const DAY = 24 * 3_600_000;
  const c = ctx.cluster({ images: { [image]: { run: { ms: 20 * 60_000, log: 'sent 412 invoices' } } } });
  if (!ctx.apply(c)) return;
  const j = ctx.need('CronJob', 'invoices');
  if (!j) return;
  c.run(4 * DAY);
  const runs = c.get('CronJob', 'invoices').status.runs;
  ctx.show('the runs of four days, in India', runs.length ? runs.slice(0, 8).map((r) => at(r.at)) : ['(none)']);
  t.equal([...new Set(runs.map((r) => at(r.at).slice(-5)))], ['02:30'], 'It runs at 02:30 in India', runs.length ? `It runs at ${[...new Set(runs.map((r) => at(r.at).slice(-5)))].slice(0, 4).join(', ')} India time${ctx.at(j.line(['spec', 'schedule']))}.` : 'It never ran in four days.');
  t.equal(runs.length, 4, 'It runs once a day');

  // A run that hangs: without a deadline it is still there when the next one is due.
  const slow = ctx.cluster({ images: { [image]: { run: { ms: 30 * DAY } } } });
  ctx.apply(slow, { quiet: true });
  const active = () => slow.all('Job').filter((x) => !x.status?.condition).length;
  let most = 0;
  let longest = 0;
  for (let i = 0; i < 4 * 24 * 6; i++) {
    slow.run(10 * 60_000);
    most = Math.max(most, active());
    for (const x of slow.all('Job')) longest = Math.max(longest, (x.status?.completionTime ?? slow.now()) - (x.status?.startTime ?? slow.now()));
  }
  t.ok(Math.abs(longest - 2 * 3_600_000) < 60_000, 'A run is stopped after 2 hours', `A run that hangs goes on for ${Math.round(longest / 3_600_000)} hours. The deadline belongs in the spec of the job template.`);
  t.equal(j.object.spec.concurrencyPolicy, 'Forbid', 'A run is skipped while the last one is still going', `The policy is ${j.object.spec.concurrencyPolicy}: ${j.object.spec.concurrencyPolicy === 'Replace' ? 'the new run would stop the old one half way' : 'a second run starts beside the first'}.`);
  t.ok(most <= 1, 'Two runs are never active together', `${most} runs were active at the same time.`);
}
