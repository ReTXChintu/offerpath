// Helpers every check script of this plugin can use. They run in QuickJS,
// before the step's checks.js. The page is compiled by Tailwind and rendered
// by the browser; checks read the result through ctx (ctx.style, ctx.box,
// ctx.force, ctx.emulate, …: docs/learn.md). They never look for a class
// name, so any classes that give the right page pass.

const PHONE = { width: 375 };
const TABLET = { width: 768 };
const LAPTOP = { width: 1280 };

const plural = (n, one, many) => `${n} ${n === 1 ? one : (many ?? one + 's')}`;
/** Two lengths are the same, give or take sub-pixel rounding. */
const near = (a, b, tolerance = 1.5) => Math.abs(a - b) <= tolerance;
const px = (value) => parseFloat(value) || 0;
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

/** The theme colours the tasks name, as Tailwind 4 defines them (lightness, chroma, hue). */
const COLOURS = {
  'slate-50': [0.984, 0.003, 247.858],
  'slate-100': [0.968, 0.007, 247.896],
  'slate-200': [0.929, 0.013, 255.508],
  'slate-300': [0.869, 0.022, 252.894],
  'slate-400': [0.704, 0.04, 256.788],
  'slate-500': [0.554, 0.046, 257.417],
  'slate-600': [0.446, 0.043, 257.281],
  'slate-700': [0.372, 0.044, 257.287],
  'slate-800': [0.279, 0.041, 260.031],
  'slate-900': [0.208, 0.042, 265.755],
  'slate-950': [0.129, 0.042, 264.695],
  'gray-200': [0.928, 0.006, 264.531],
  'sky-300': [0.828, 0.111, 230.318],
  'sky-400': [0.746, 0.16, 232.661],
  'blue-500': [0.623, 0.214, 259.815],
  'blue-600': [0.546, 0.245, 262.881],
  'blue-700': [0.488, 0.243, 264.376],
  'green-700': [0.527, 0.154, 150.069],
  'amber-700': [0.555, 0.163, 48.998],
  'red-700': [0.505, 0.213, 27.518],
};

/** A computed colour as { space, v: [a, b, c], alpha }: rgb in 0-255, oklch and oklab with lightness 0-1. */
function colourOf(value) {
  const m = /^(rgba?|oklch|oklab|color)\(([^)]*)\)$/.exec(String(value ?? '').trim());
  if (!m) return null;
  const parts = m[2].replace(/^srgb\s+/, '').split(/[\s,/]+/).filter(Boolean);
  const num = (s, i) => (s === 'none' ? 0 : /%$/.test(s) ? parseFloat(s) / 100 : parseFloat(s)) * (m[1] === 'color' && i < 3 ? 255 : 1);
  const n = parts.map(num);
  return { space: m[1].startsWith('rgb') || m[1] === 'color' ? 'rgb' : m[1], v: n.slice(0, 3), alpha: n[3] ?? 1 };
}
/** Is a computed colour this theme colour (`blue-600`, `white`, `black`)? */
function isColour(value, name, alpha = 1) {
  const c = colourOf(value);
  if (!c || Math.abs(c.alpha - alpha) > 0.02) return false;
  if (name === 'white' || name === 'black') {
    const all = name === 'white' ? 1 : 0;
    return c.space === 'rgb' ? c.v.every((x) => Math.abs(x - all * 255) < 1) : Math.abs(c.v[0] - all) < 0.002 && Math.abs(c.v[1]) < 0.002;
  }
  const want = COLOURS[name];
  if (!want) throw new Error(`The checks know no colour "${name}".`);
  if (c.space === 'oklch') return Math.abs(c.v[0] - want[0]) < 0.003 && Math.abs(c.v[1] - want[1]) < 0.003 && Math.abs(c.v[2] - want[2]) < 0.5;
  if (c.space === 'oklab') {
    const h = (want[2] * Math.PI) / 180;
    return Math.abs(c.v[0] - want[0]) < 0.004 && Math.abs(c.v[1] - want[1] * Math.cos(h)) < 0.004 && Math.abs(c.v[2] - want[1] * Math.sin(h)) < 0.004;
  }
  return false;
}
/** Two computed colours are the same colour. */
const sameColour = (a, b) => {
  const x = colourOf(a);
  const y = colourOf(b);
  return !!x && !!y && x.space === y.space && Math.abs(x.alpha - y.alpha) < 0.02 && x.v.every((n, i) => Math.abs(n - y.v[i]) < (x.space === 'rgb' ? 1.5 : 0.004) * (x.space === 'oklch' && i === 2 ? 100 : 1));
};

/** One line for several properties of an element: `{ 'padding-left': '16px' }`; a colour as `{ colour: 'white' }`. */
async function looks(ctx, t, selector, wanted, label, view) {
  const got = await ctx.style(selector, Object.keys(wanted), ...(view ? [view] : []));
  if (!got) return t.fail(label, `The page has no element that matches ${selector}. Keep the ids and the text as they are.`);
  const wrong = Object.entries(wanted).filter(([prop, want]) =>
    typeof want === 'object' ? !isColour(got[prop], want.colour, want.alpha ?? 1) : typeof want === 'number' ? !near(px(got[prop]), want, 0.6) : got[prop] !== want,
  );
  const say = ([prop, want]) => `${prop} is ${got[prop] || 'not set'}, not ${typeof want === 'object' ? want.colour + (want.alpha ? ` at ${want.alpha * 100}%` : '') : typeof want === 'number' ? `${want}px` : want}`;
  return t.ok(wrong.length === 0, label, `On ${selector}: ${wrong.map(say).join('; ')}.`);
}

/** A red line when the page scrolls sideways at a width. */
async function fits(ctx, t, view) {
  const doc = await ctx.doc(view);
  return t.ok(doc.scrollWidth <= doc.width + 1, `No sideways scrolling at ${view.width} px`, `At ${view.width} px wide the content is ${doc.scrollWidth} px wide, so the page scrolls sideways.`);
}
/** The lab is about utilities: styles written in the HTML itself don't count. */
const utilitiesOnly = (ctx, t) =>
  t.ok(!/<style\b/i.test(ctx.html) && !/\sstyle\s*=/i.test(ctx.html), 'Styled with classes only', 'Take the style attribute or <style> element out: this step is about utility classes.');

/** Text and background of an element reach WCAG AA. */
async function readable(ctx, t, selectors, label, view) {
  for (const sel of selectors) {
    const c = await ctx.contrast(sel, ...(view ? [view] : []));
    if (!c || !c.aa) return t.fail(label, c ? `${sel} has a contrast of ${c.ratio}:1; ${c.large ? 'large text needs 3:1' : 'text needs 4.5:1'}.` : `The page has no ${sel}.`);
  }
  return t.pass(label);
}

/** A visible focus indicator: an outline or a ring that was not there at rest. */
async function focusRing(ctx, selector, view) {
  const props = ['outline-style', 'outline-width', 'outline-color', 'box-shadow'];
  const args = view ? [view] : [];
  await ctx.force(selector, null, ...args);
  const rest = await ctx.style(selector, props, ...args);
  await ctx.force(selector, 'focus-visible', ...args);
  const on = await ctx.style(selector, props, ...args);
  await ctx.force(selector, null, ...args);
  const alpha = (colour) => colourOf(colour)?.alpha ?? 1;
  const outline = on['outline-style'] !== 'none' && px(on['outline-width']) >= 1 && alpha(on['outline-color']) > 0.3;
  // A ring is a box-shadow with a spread and no blur; ignore Tailwind's empty layers.
  const spreads = (shadow) => [...String(shadow).matchAll(/0px 0px 0px (\d*\.?\d+)px/g)].map((m) => px(m[1]));
  const ring = on['box-shadow'] !== rest['box-shadow'] && spreads(on['box-shadow']).some((w) => w >= 1);
  const width = Math.max(outline ? px(on['outline-width']) : 0, ring ? Math.max(...spreads(on['box-shadow'])) : 0);
  return { visible: outline || ring, width };
}

/** Runs the learner's script as text (it never runs in the page) and returns the names it declared. */
function loadOrFail(ctx, t, code, names) {
  const src = `(function () {'use strict';${code.replace(/^[ \t]*export default /gm, '').replace(/^[ \t]*export /gm, '')}\n;return { ${names.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(', ')} };\n})`;
  let values;
  try {
    values = (0, eval)(src)();
  } catch (err) {
    const line = /<input>:(\d+)/.exec((err && err.stack) || '');
    t.fail('Your code runs', `${err && err.name}: ${err && err.message}${line ? ` (line ${line[1]})` : ''}`);
    return null;
  }
  for (const n of names) {
    if (typeof values[n] !== 'function') {
      t.fail(`${n}() exists`, `Keep a function called ${n}: the checks call it.`);
      return null;
    }
  }
  return values;
}
