export default async function check(ctx, t) {
  const doc = await ctx.doc();
  const title = doc.title;
  t.ok(/react developer/i.test(title) && /acme/i.test(title), 'The title names the role and the company', `The title is "${title}". Name the role (React developer) and the company (Acme Labs).`);
  t.ok(title.length >= 20 && title.length <= 60, `The title is ${title.length} characters (20 to 60)`, `The title is ${title.length} characters long. Between 20 and 60 it fits a search result without being cut off.`);
  t.ok((await ctx.count('head > title')) === 1, 'There is one title, in the head');

  const descriptions = await ctx.all('head > meta[name="description"]');
  const text = squash(descriptions[0]?.attrs.content);
  t.ok(descriptions.length === 1, 'There is one meta description', descriptions.length ? 'Keep a single meta description.' : 'The head has no meta description, so search engines pick their own snippet.');
  t.ok(text.length >= 50 && text.length <= 160, `The description is ${text.length} characters (50 to 160)`, text ? `The description is ${text.length} characters long. Aim for 50 to 160.` : 'Put the description\'s text in the content attribute.');
  t.ok(/react/i.test(text), 'It describes this page', 'Mention the role in the description.');

  const canonical = await ctx.all('head > link[rel="canonical"]');
  const href = canonical[0]?.attrs.href ?? '';
  t.ok(canonical.length === 1, 'There is one canonical link', canonical.length ? 'A page has one canonical address.' : 'The head has no <link rel="canonical">.');
  t.ok(href === 'https://jobs.example.com/jobs/react-developer-acme', 'It is the page\'s absolute address', href ? `The canonical is "${href}". Use the full address from the task, starting with https://.` : 'Put the address in the link\'s href.');
}
