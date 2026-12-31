export default async function check(ctx, t) {
  const marks = await ctx.landmarks();
  const count = (role) => withRole(marks, role).length;
  t.ok(count('banner') === 1, 'One banner: the top bar is a <header>', count('banner') ? 'There is more than one banner. A page has one top-level <header>.' : 'A screen reader finds no banner. Make the top bar a <header>, directly in the body.');
  t.ok(count('navigation') >= 1, 'The links are a navigation', 'A screen reader finds no navigation. Wrap the links in a <nav>.');
  t.ok((await ctx.count('nav a[href]')) === 2, 'Both links are inside the navigation', 'The Jobs and Companies links belong inside the <nav>.');
  t.ok(count('main') === 1, 'Exactly one main content area', count('main') ? 'There is more than one <main>. A page has one.' : 'A screen reader finds no main content. Make the middle part a <main>.');
  t.ok((await ctx.count('main h1')) === 1, 'The page heading is inside the main area', 'Keep the <h1> inside <main>.');
  const articles = await ctx.all('article');
  t.ok(articles.length === 2 && articles.every((a) => a.children.includes('h2')), 'Each job is an article with its heading', `The page has ${plural(articles.length, 'article')}. Each of the two jobs should be an <article> that keeps its <h2>.`);
  t.ok(count('complementary') === 1 && (await ctx.count('aside h2')) === 1, 'The tips are an aside', 'Make the "Tips" box an <aside>, beside the main content, not inside it.');
  t.ok(count('contentinfo') === 1, 'One footer for the page', count('contentinfo') ? 'There is more than one page footer.' : 'A screen reader finds no page footer. Make the bottom bar a <footer>, directly in the body.');
  t.ok(lower(await ctx.text('footer')).includes('2026'), 'The content is still there', 'Keep the text of the footer.');
}
