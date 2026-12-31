export const setup = `
CREATE TABLE login_failures (email VARCHAR(160) NOT NULL PRIMARY KEY, failures INT NOT NULL, last_at DATETIME NOT NULL);
INSERT INTO login_failures VALUES ('meera@example.com', 2, '2026-03-01 18:00:00'), ('tom@example.com', 1, '2026-03-01 08:00:00');`;
export default async function check(ctx, t) {
  await ctx.run();
  const row = async (email) => (await ctx.q('SELECT failures, last_at FROM login_failures WHERE email = ?', [email]))[0];
  const meera = await row('meera@example.com');
  t.equal(meera?.failures, 3, 'Meera goes from 2 to 3 failures');
  t.equal(meera?.last_at, '2026-03-02 09:30:00', 'Her last failure has the new time');
  t.equal((await row('tom@example.com'))?.failures, 1, 'Tom’s row is unchanged');
  await ctx.q("DELETE FROM login_failures WHERE email = 'meera@example.com'");
  await ctx.run({ label: 'It runs for an email that is new' });
  t.equal((await row('meera@example.com'))?.failures, 1, 'A new email starts at 1 failure');
}
