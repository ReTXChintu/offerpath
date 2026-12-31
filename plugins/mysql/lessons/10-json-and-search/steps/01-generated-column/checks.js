export const setup = `
CREATE TABLE events (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, payload JSON NOT NULL, created_at DATETIME NOT NULL);
SET SESSION cte_max_recursion_depth = 10000;
INSERT INTO events (payload, created_at)
WITH RECURSIVE s (n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM s WHERE n < 6000)
SELECT IF(n % 10 = 0, JSON_OBJECT('type', 'visit', 'page', '/'), JSON_OBJECT('type', ELT(1 + n % 3, 'click', 'view', 'buy'), 'userId', 1 + CRC32(n) % 400, 'page', '/home')),
       TIMESTAMPADD(MINUTE, n, '2026-03-01') FROM s;`;
export default async function check(ctx, t) {
  const run = await ctx.run();
  const query = ctx.needQuery(run);
  const col = (await ctx.columns('events')).user_id;
  if (!t.ok(!!col, 'events has a column user_id')) return;
  t.ok(/int/.test(col.type), 'It holds whole numbers', `Its type is ${col.type}.`);
  await ctx.q(`INSERT INTO events (payload, created_at) VALUES ('{"type": "buy", "userId": 7777}', NOW())`);
  await ctx.q("UPDATE events SET payload = JSON_SET(payload, '$.userId', 8888) WHERE id = 1");
  const [{ n }] = await ctx.q('SELECT COUNT(*) AS n FROM events WHERE user_id IN (7777, 8888)');
  t.equal(Number(n), 2, 'It follows the JSON, for new and for changed events', 'After a new event for user 7777, and a payload changed to user 8888, user_id does not show both. A normal column has to be kept up to date by every writer.');
  t.rows(run.rows, await ctx.q("SELECT id FROM events WHERE JSON_EXTRACT(payload, '$.userId') = 42"), 'The SELECT returns user 42’s events');
  const plan = await ctx.explain(query);
  t.ok(plan.key('events') !== null && plan.type('events') !== 'index', 'It uses an index', `The plan: ${plan.line}`);
  t.info('The plan', `${plan.line}; really read: ${await ctx.rowsExamined(query)} rows`);
}
