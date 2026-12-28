// "use cache" + cacheLife + cacheTag, and updateTag in a Server Action (cache-lab).
export default async function check(ctx, t) {
  const dir = 'cache-lab/app/exercises/17-use-cache';
  ctx.has(`${dir}/data.ts`, [
    [/["']use cache["']/, 'getStats has the "use cache" directive', 'Put the "use cache" directive on the first line of getStats.'],
    [/cacheLife\s*\(/, 'It calls cacheLife(...)', 'Set the lifetime with cacheLife and "minutes".'],
    [/cacheTag\s*\(\s*["']stats["']\s*\)/, 'It tags the entry with cacheTag("stats")', 'Give the entry the tag "stats" with cacheTag.'],
    [/connection\s*\(/, 'connection() is gone', 'connection() waits for a real request, which a cached function can\'t do. Remove it.', true],
  ]);
  ctx.has(`${dir}/actions.ts`, [
    [/updateTag\s*\(\s*["']stats["']\s*\)/, 'refreshStats calls updateTag("stats")', 'Import updateTag from next/cache and call it with "stats".'],
  ]);
  const url = '/exercises/17-use-cache';
  const server = ctx.cache;
  const views = async () => ctx.testid((await ctx.get(url, { server })).html, 'views');
  const first = await ctx.get(url, { server });
  if (ctx.down(first, server)) return;
  t.ok(first.status === 200, 'The cache-lab page answers 200', `Got ${first.status}. Look at the dev server output below.`);
  const a = ctx.testid(first.html, 'views');
  const b = await views();
  t.ok(a && a === b, 'Two reloads show the same number (cached)', `Got ${a} then ${b}: the value changes on every request, so it isn't cached yet.`);
  const post = await ctx.postForm(url, {}, { server });
  if (post.error) {
    t.fail('The "Refresh stats" form posts to the Server Action', `Could not submit the form (${post.error}).`);
    return;
  }
  const d = await views();
  const e = await views();
  t.ok(d && d !== b, 'After "Refresh stats" the number changes (updateTag)', `Before ${b}, after ${d}. Call updateTag("stats") in refreshStats.`);
  t.ok(d && d === e, '...and then it is cached again', `Got ${d} then ${e}.`);
}
