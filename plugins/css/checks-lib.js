// Helpers every check script of this plugin can use. They run in QuickJS,
// before the step's checks.js; the page itself is read through ctx
// (ctx.style, ctx.box, ctx.boxes, ctx.rules, ctx.topAt, …: docs/learn.md).
// Sizes come from the real layout at a viewport width: { width: 375 } is a
// phone, 768 a tablet, 1280 (the default) a laptop.

const PHONE = { width: 375 };
const TABLET = { width: 768 };
const LAPTOP = { width: 1280 };

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const lower = (s) => squash(s).toLowerCase();
const plural = (n, one, many) => `${n} ${n === 1 ? one : (many ?? one + 's')}`;
/** Two lengths are the same, give or take sub-pixel rounding. */
const near = (a, b, tolerance = 1.5) => Math.abs(a - b) <= tolerance;
const px = (value) => parseFloat(value);
const round = (n) => Math.round(n * 10) / 10;

/** The different values in a list, ignoring sub-pixel differences. */
function distinct(values, tolerance = 2) {
  const out = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    if (!out.length || v - out[out.length - 1] > tolerance) out.push(v);
  }
  return out;
}
/** How many columns a set of boxes forms (their different left edges), and how many rows. */
const columns = (boxes) => distinct(boxes.map((b) => b.left)).length;
const rows = (boxes) => distinct(boxes.map((b) => b.top)).length;
const centerX = (box) => box.left + box.width / 2;
const centerY = (box) => box.top + box.height / 2;

/** The rules the learner wrote (styles.css), not the page's own. */
const mine = (rules) => rules.filter((r) => r.file === 'styles.css');
/** Rules whose selector list has `selector` (a string), or matches it (a RegExp). */
const rulesFor = (rules, selector) =>
  rules.filter((r) =>
    typeof selector === 'string'
      ? r.selector.split(',').some((s) => s.trim() === selector)
      : selector.test(r.selector),
  );
/** A red line when the learner's CSS uses !important. */
function noImportant(t, rules) {
  const forced = mine(rules).filter((r) => r.important.length);
  return t.ok(forced.length === 0, 'No !important', forced.length ? `"${forced[0].selector}" uses !important on ${forced[0].important[0]}. Win with the cascade instead.` : '');
}
/** A red line when the page scrolls sideways at a width. */
async function fits(ctx, t, view) {
  const doc = await ctx.doc(view);
  return t.ok(doc.scrollWidth <= doc.width + 1, `No sideways scrolling at ${view.width} px`, `At ${view.width} px wide the content is ${doc.scrollWidth} px wide, so the page scrolls sideways.`);
}
/** Colours as the browser reports them, without spaces: rgb(1,2,3). */
const rgb = (value) => String(value ?? '').replace(/\s+/g, '');

/**
 * A rule's outline: its style and its width in px. When the value uses var(),
 * the browser keeps only the shorthand as written, so that is read too.
 */
function outlineOf(rule) {
  const d = rule.declarations;
  if (d['outline-style']) return { style: d['outline-style'], width: px(d['outline-width']) || 0 };
  const m = /(?:^|;)\s*outline:\s*([^;]+)/.exec(rule.text);
  if (!m) return { style: '', width: 0 };
  const style = /\b(solid|dashed|dotted|double|none|auto)\b/.exec(m[1])?.[1] ?? '';
  const width = /(\d*\.?\d+)px/.exec(m[1]);
  return { style, width: width ? parseFloat(width[1]) : style && style !== 'none' ? 3 : 0 };
}
