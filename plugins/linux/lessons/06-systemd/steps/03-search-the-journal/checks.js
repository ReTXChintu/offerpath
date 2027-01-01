// [time, service, priority, message]
const LINES = [
  ['10:20', 'payments', 3, 'card declined order=2001'],
  ['10:48', 'payments', 6, 'paid order=2002'],
  ['11:04', 'payments', 3, 'gateway timed out order=2003'],
  ['11:05', 'payments', 4, 'retrying order=2003'],
  ['11:09', 'emails', 3, 'mailbox full customer=77'],
  ['11:31', 'payments', 6, 'no error this time order=2004'],
  ['11:32', 'payments', 3, 'gateway timed out order=2005'],
  ['11:58', 'payments', 2, 'signing key is not valid any more'],
  ['12:17', 'payments', 3, 'gateway timed out order=2006'],
  ['13:40', 'payments', 6, 'paid order=2007'],
];

export async function setup(m) {
  const unit = (n) => `[Unit]\nDescription=${n}\n\n[Service]\nType=oneshot\nExecStart=/usr/bin/cat /run/${n}.lines\n`;
  for (const n of ['payments', 'emails']) await m.put(`/etc/systemd/system/${n}.service`, unit(n), { owner: 'root' });
  await m.sh(
    `systemctl daemon-reload\n${LINES.map(([time, n, p, text]) => `date -s '2026-11-06 ${time}' >/dev/null; echo '<${p}>${text}' > /run/${n}.lines; systemctl start ${n}`).join('\n')}\ndate -s '2026-11-06 14:00' >/dev/null`,
  );
}

export default async function check(m, t) {
  const text = await m.read('/home/dev/payment-errors.txt');
  if (!t.ok(text !== null, 'The file ~/payment-errors.txt exists')) return;
  const want = LINES.filter(([time, n, p]) => n === 'payments' && p <= 3 && time >= '11:00' && time < '12:00').map((l) => l[3]);
  const missing = want.filter((w) => !text.includes(w));
  t.equal(missing, [], 'All error messages from 11 to 12 are in it', `Missing: ${missing.join('; ')}. Messages that are worse than an error count too.`);
  const extra = LINES.map((l) => l[3]).filter((l) => !want.includes(l) && text.includes(l));
  t.equal(extra, [], 'No other messages are in it', `These don’t belong there: ${extra.join('; ')}.`);
  const noise = text.split('\n').filter((l) => /systemd\[1\]/.test(l));
  t.equal(noise.length, 0, 'No lines from systemd itself are in it', 'Lines such as "Started payments" have a lower priority: filter by level.');
}
