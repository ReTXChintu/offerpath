// Helpers every check script of this plugin can use. They run in QuickJS,
// before the step's checks.js; the page itself is read through ctx
// (ctx.count, ctx.el, ctx.all, ctx.name, ctx.outline, …: docs/learn.md).

/** Runs of white space as one space. */
const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const lower = (s) => squash(s).toLowerCase();
const plural = (n, one, many) => `${n} ${n === 1 ? one : (many ?? one + 's')}`;
const quoted = (list) => list.map((x) => `"${x}"`).join(', ');
/** The HTML without its comments, so a tag in a comment does not count. */
const source = (html) => String(html ?? '').replace(/<!--[\s\S]*?-->/g, '');

/** A green line when the page has `selector`, a red one with `message` when it has not. */
async function need(ctx, t, selector, label, message) {
  const n = await ctx.count(selector);
  t.ok(n > 0, label, message);
  return n;
}

/** A green line when the page has exactly `n` of `selector`. */
async function exactly(ctx, t, n, selector, label, message) {
  const found = await ctx.count(selector);
  t.ok(found === n, label, `${message} (The page has ${found}.)`);
  return found === n;
}

/** The landmarks with this role. */
const withRole = (landmarks, role) => landmarks.filter((l) => l.role === role);

/** An attribute's value as a list of lowercase words (`rel`, `class`, `aria-describedby`). */
const tokens = (value) => lower(value).split(' ').filter(Boolean);

/** How a field is named, in words, for messages. */
const NAME_FROM = {
  label: 'a <label>',
  'aria-label': 'aria-label',
  'aria-labelledby': 'aria-labelledby',
  placeholder: 'only its placeholder',
  title: 'only its title attribute',
  alt: 'its alt text',
  content: 'its own text',
  legend: 'its <legend>',
  caption: 'its <caption>',
};
const namedBy = (el) => (el && el.nameFrom ? NAME_FROM[el.nameFrom] ?? el.nameFrom : 'nothing');

/** `srcset` as candidates: [{ url, width, density }]. */
const srcset = (value) =>
  String(value ?? '')
    .split(',')
    .map((part) => part.trim().split(/\s+/))
    .filter((p) => p[0])
    .map(([url, d]) => ({
      url,
      width: /^\d+w$/.test(d ?? '') ? parseInt(d, 10) : null,
      density: /^[\d.]+x$/.test(d ?? '') ? parseFloat(d) : null,
    }));
