import { randomBytes, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const derive = (password, salt, N, r, p, length) => scrypt(password, salt, length, { N, r, p, maxmem: 512 * 1024 * 1024 });

export default async function check(ctx, t) {
  const mod = await ctx.load(['hashPassword', 'verifyPassword']);
  if (!mod) return;
  const password = 'correct horse battery';

  let ticks = 0;
  const timer = setInterval(() => (ticks += 1), 5);
  const first = await mod.hashPassword(password);
  const during = ticks;
  clearInterval(timer);
  const parts = String(first).split('$');
  const [name, N, r, p] = [parts[0], ...parts.slice(1, 4).map(Number)];
  const format = parts.length === 6 && name === 'scrypt' && [N, r, p].every((n) => Number.isInteger(n) && n > 0);
  if (!t.ok(format, 'The stored text is scrypt$N$r$p$salt$hash', `It is ${ctx.show(first)}.`)) return;
  const salt = Buffer.from(parts[4], 'base64url');
  const hash = Buffer.from(parts[5], 'base64url');
  t.ok(N * r * p >= 16384 * 8 * 5 && N >= 8192, 'It is slow enough for passwords', `N=${N}, r=${r}, p=${p} is cheaper than the task asks for.`);
  t.ok(salt.length >= 16 && hash.length >= 32, 'The salt has 16 bytes and the hash 32', `They have ${salt.length} and ${hash.length} bytes. Are both written as base64url?`);
  if (N * r * p <= 2 ** 24 && hash.length) {
    const again = await derive(password, salt, N, r, p, hash.length);
    t.ok(again.equals(hash), 'The text says how it was made: the same values give the same hash', 'Deriving the key again from the stored cost and salt gives another hash. Is the salt you store the one you used, as bytes?');
  }
  t.ok(during >= 2, 'The server goes on working while a password is hashed', 'Nothing else could run in the meantime. Every login would stop all other requests. Use the asynchronous scrypt.');

  const [second, right, wrong, near] = await Promise.all([
    mod.hashPassword(password),
    mod.verifyPassword(password, first),
    mod.verifyPassword('correct horse', first),
    mod.verifyPassword(`${password} `, first),
  ]);
  t.ok(second !== first, 'Two people with the same password have different hashes', 'Both hashes are equal, so one guess breaks both accounts. Is the salt random each time?');
  t.equal(right, true, 'The right password is accepted');
  t.equal([wrong, near], [false, false], 'A wrong password is refused, also with one extra space');

  const oldSalt = randomBytes(16);
  const old = ['scrypt', 4096, 8, 1, oldSalt.toString('base64url'), (await derive('from 2015', oldSalt, 4096, 8, 1, 32)).toString('base64url')].join('$');
  const older = await ctx.attempt(() => mod.verifyPassword('from 2015', old));
  t.equal(older.error ? ctx.describe(older.error) : older.value, true, 'An older hash with a lower cost still works');
  const none = await ctx.attempt(() => mod.verifyPassword('anything', null));
  t.equal(none.error ? ctx.describe(none.error) : none.value, false, 'An account without a password: false, not an error');
}
