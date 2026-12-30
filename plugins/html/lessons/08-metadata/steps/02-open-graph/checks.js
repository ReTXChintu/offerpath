export default async function check(ctx, t) {
  const og = async (key) => squash(await ctx.attr(`head > meta[property="og:${key}"]`, 'content'));
  const wrong = await ctx.all('meta[name^="og:"]');
  t.ok(wrong.length === 0, 'Open Graph tags use the property attribute', wrong.length ? `<meta name="${wrong[0].attrs.name}"> is not read as Open Graph. The attribute is called property.` : '');

  const title = await og('title');
  t.ok(/react developer/i.test(title), 'og:title names the role', title ? `og:title is "${title}". Name the role.` : 'There is no og:title, so the preview card has no headline.');
  t.ok((await og('description')).length >= 20, 'og:description says something about the job', 'Add an og:description of at least 20 characters.');
  t.ok((await og('type')) === 'website', 'og:type is "website"', 'Set og:type to website.');
  t.ok((await og('url')) === 'https://jobs.example.com/jobs/react-developer-acme', 'og:url is the page\'s address', 'Set og:url to the full address of the page.');

  const image = await og('image');
  t.ok(/^https:\/\/jobs\.example\.com\/og\/react-developer-acme\.png$/.test(image), 'og:image is an absolute address', image ? `og:image is "${image}". The app that builds the preview is not on your site: give it the full address, starting with https://jobs.example.com.` : 'There is no og:image, so the preview card has no picture.');

  const card = squash(await ctx.attr('head > meta[name="twitter:card"]', 'content'));
  t.ok(card === 'summary_large_image', 'The Twitter card is a large image', card ? `twitter:card is "${card}". For a large image it is summary_large_image.` : 'Add <meta name="twitter:card">. Unlike Open Graph, it uses name.');
  t.ok((await ctx.count('body meta')) === 0, 'All of them are in the head', 'Meta tags belong in the head.');
}
