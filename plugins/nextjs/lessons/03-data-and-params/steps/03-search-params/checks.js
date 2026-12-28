// Filter by ?q= (title or tags, any case).
const titles = (html, ctx) => ctx.testid(html, 'results') ?? '';

export default async function check(ctx, t) {
  ctx.has('app/exercises/08-search-params/page.tsx', [
    [/await\s+searchParams/, 'The page awaits searchParams', 'Await searchParams before reading q.'],
  ]);
  const all = await ctx.get('/exercises/08-search-params');
  if (ctx.down(all)) return;
  t.ok(all.status === 200, 'The page answers 200', `Got ${all.status}. Look at the dev server output below.`);
  const allText = titles(all.html, ctx);
  t.ok(['React Developer', 'Go Developer', 'Next.js Engineer'].every((x) => allText.includes(x)), 'Without ?q every job is shown', `The list shows "${allText.slice(0, 90)}". With no q, keep every job.`);
  const react = titles((await ctx.get('/exercises/08-search-params?q=react')).html, ctx);
  t.ok(react.includes('React Developer') && react.includes('Full Stack Developer') && !react.includes('Go Developer'), '?q=react shows the React jobs (title or tag)', `?q=react shows "${react.slice(0, 90)}". Full Stack Developer matches by its react tag.`);
  const go = titles((await ctx.get('/exercises/08-search-params?q=Go')).html, ctx);
  t.ok(go.includes('Go Developer') && !go.includes('React Developer'), '?q=Go shows only the Go job (case does not matter)', `?q=Go shows "${go.slice(0, 90)}". Lower-case the query before comparing.`);
  const none = titles((await ctx.get('/exercises/08-search-params?q=cobol')).html, ctx);
  t.ok(!/Developer|Engineer/.test(none), '?q=cobol shows no jobs', `?q=cobol shows "${none.slice(0, 90)}".`);
}
