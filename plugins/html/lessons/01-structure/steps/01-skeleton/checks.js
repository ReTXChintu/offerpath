export default async function check(ctx, t) {
  const doc = await ctx.doc();
  t.ok(doc.doctype === 'html', 'The page starts with the HTML doctype', 'There is no <!doctype html> at the top, so browsers fall back to quirks mode.');
  t.ok(/^en\b/i.test(doc.lang), 'The html element says the page is in English', doc.lang ? `lang is "${doc.lang}". This page is in English.` : 'The html element has no lang attribute, so a screen reader has to guess the language.');

  const charset = await ctx.attr('meta[charset]', 'charset');
  t.ok(lower(charset) === 'utf-8', 'The charset is UTF-8', charset ? `The charset is "${charset}". Use UTF-8.` : 'The head has no charset meta. Without it the "–" in the text can show as broken characters.');
  const first = await ctx.el('head > :first-child');
  t.ok(!!first && first.tag === 'meta' && 'charset' in first.attrs, 'The charset comes first in the head', 'Put the charset meta before everything else in the head: it must be within the first 1024 bytes.');

  const viewport = lower(await ctx.attr('meta[name="viewport"]', 'content'));
  t.ok(/width\s*=\s*device-width/.test(viewport) && /initial-scale\s*=\s*1(\.0)?\b/.test(viewport), 'The viewport uses the device width', viewport ? `The viewport content is "${viewport}". It needs width=device-width and initial-scale=1.` : 'There is no viewport meta, so a phone shows the page zoomed out at about 980 px.');
  t.ok(!/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0)?\b/.test(viewport), 'People can still zoom', 'Remove user-scalable=no and maximum-scale=1: they stop people from zooming.');

  t.ok(doc.title.length >= 10 && lower(doc.title) !== 'untitled' && /asha/i.test(doc.title), 'The title says whose page this is', `The title is "${doc.title}". Name the person, in at least 10 characters.`);
  t.ok((await ctx.count('h1')) === 1, 'The content is still there');
}
