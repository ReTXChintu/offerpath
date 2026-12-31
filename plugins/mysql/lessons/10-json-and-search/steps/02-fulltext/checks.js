export const setup = `
CREATE TABLE articles (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, title VARCHAR(120) NOT NULL, body TEXT NOT NULL);
INSERT INTO articles (title, body) VALUES
 ('Choosing an index', 'Start from the query and look at its conditions.'),
 ('Why is my report slow?', 'Most often a missing index is the reason.'),
 ('Postgres notes', 'How an index differs in postgres and elsewhere.'),
 ('Nightly reindexing', 'The search service is rebuilt every night.'),
 ('Backups', 'A copy of the data every night, kept for two weeks.'),
 ('Moving from another database', 'Every index of the postgres server was reviewed.'),
 ('INDEX hints', 'They force a plan. Use them as a last resort.'),
 ('Deadlocks', 'Two transactions wait for each other.');`;
export default async function check(ctx, t) {
  const run = await ctx.run();
  const query = ctx.needQuery(run);
  const ft = (await ctx.indexes('articles')).find((i) => i.type === 'FULLTEXT');
  t.ok(ft && [...ft.columns].sort().join() === 'body,title', 'One full-text index covers title and body', ft ? `The full-text index holds ${ft.columns.join(', ')}.` : 'There is no full-text index on articles.');
  const ids = (run.rows ?? []).map((r) => Number(r.id)).sort((a, b) => a - b);
  t.equal(ids, [1, 2, 7], 'It finds articles 1, 2 and 7');
  const plan = await ctx.explain(query);
  t.equal(plan.type('articles'), 'fulltext', 'The search uses the full-text index', `The plan: ${plan.line}`);
}
