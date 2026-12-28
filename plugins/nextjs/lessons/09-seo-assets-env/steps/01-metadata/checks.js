// A static metadata export and generateMetadata, rendered into <head>.
export default async function check(ctx, t) {
  const r = await ctx.get('/exercises/20-metadata');
  if (ctx.down(r)) return;
  const title = (html) => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? null;
  t.equal(title(r.html), 'Metadata Lesson | Next Playground', 'The list page\'s <title> is "Metadata Lesson | Next Playground"', `The title is ${JSON.stringify(title(r.html))}. Export metadata with the title "Metadata Lesson" (the layout adds the suffix).`);
  t.ok(/<meta name="description" content="Learn the Next\.js Metadata API"/.test(r.html), 'The list page has the meta description', 'Add description to the metadata object.');
  const p = await ctx.get('/exercises/20-metadata/hello-nextjs');
  t.equal(title(p.html), 'Hello Next.js | Next Playground', 'A post\'s <title> comes from generateMetadata', `The title is ${JSON.stringify(title(p.html))}. Return the post's title from generateMetadata.`);
  t.ok(/<meta name="description" content="The App Router uses folders for routes\."/.test(p.html), 'A post\'s description is its body', 'Return the post body as description.');
  const q = await ctx.get('/exercises/20-metadata/caching-101');
  t.equal(title(q.html), 'Caching 101 | Next Playground', 'Another post gets its own title', 'Use the slug from params.');
  const none = await ctx.get('/exercises/20-metadata/nothing-here');
  t.equal(title(none.html), 'Post not found | Next Playground', 'A missing post gets the title "Post not found"', `The title is ${JSON.stringify(title(none.html))}.`);
}
