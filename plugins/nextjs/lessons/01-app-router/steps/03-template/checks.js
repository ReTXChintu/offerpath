// template.tsx: remounts on every navigation.
export default async function check(ctx, t) {
  ctx.has('app/exercises/02-layouts/template.tsx', [
    [/export\s+default/, 'template.tsx has a default export', 'Export the template component as the default export.'],
    [/\{\s*children\s*\}/, 'template.tsx renders the children', 'A template must render its children, like a layout.'],
  ]);
  for (const [url, text] of [
    ['/exercises/02-layouts', 'Overview page'],
    ['/exercises/02-layouts/settings', 'Settings page'],
  ]) {
    const r = await ctx.get(url);
    if (ctx.down(r)) return;
    t.ok(r.status === 200, `${url} answers 200`, `Got ${r.status}.`);
    t.ok(r.html.includes(text), `${url} still shows its page`, 'Render children inside the template.');
    t.ok(r.html.includes('data-testid="template"'), `${url} is wrapped by the template`, 'Render <div data-testid="template"> in template.tsx.');
    t.ok(r.html.includes('Template counter'), `${url} shows the "Template counter"`, 'Add the Counter with label "Template counter" inside the template.');
    t.ok(r.html.includes('Layout counter'), `${url} still has the layout's counter`, 'Keep the layout as it was: it renders the Layout counter.');
    const order = r.html.indexOf('Layout counter') < r.html.indexOf('Template counter');
    t.ok(order, 'The template sits inside the layout', 'Layout → template → page: the layout counter comes first in the HTML.');
  }
}
