/**
 * What assistive technology gets from a rendered page: roles, accessible
 * names, the heading outline, landmarks and the tab order. Computed from
 * the live document (computed styles decide what is hidden), never from text.
 *
 * Names follow the accessible name computation (`dom-accessibility-api`, the
 * one Testing Library uses); roles follow HTML's implicit ARIA semantics for
 * the elements interview lessons use.
 */
import { computeAccessibleName } from 'dom-accessibility-api';

const attr = (el: Element, name: string): string | null =>
  Element.prototype.getAttribute.call(el, name);
const tagOf = (el: Element) => el.localName.toLowerCase();
const viewOf = (el: Element) => el.ownerDocument.defaultView;

/** Elements that make a `header` or `footer` a plain group instead of a landmark. */
const SECTIONING = 'article, aside, main, nav, section';
const SECTIONING_ROLES = ['article', 'complementary', 'main', 'navigation', 'region'];

function insideSectioning(el: Element): boolean {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.matches(SECTIONING)) return true;
    const role = attr(p, 'role');
    if (role && SECTIONING_ROLES.includes(role.trim().split(/\s+/)[0]!)) return true;
  }
  return false;
}

const INPUT_ROLES: Record<string, string | null> = {
  button: 'button',
  submit: 'button',
  reset: 'button',
  image: 'button',
  checkbox: 'checkbox',
  radio: 'radio',
  range: 'slider',
  number: 'spinbutton',
  search: 'searchbox',
  email: 'textbox',
  tel: 'textbox',
  text: 'textbox',
  url: 'textbox',
  hidden: null,
  password: null,
  color: null,
  date: null,
  'datetime-local': null,
  file: null,
  month: null,
  time: null,
  week: null,
};

const PLAIN_ROLES: Record<string, string> = {
  article: 'article',
  aside: 'complementary',
  blockquote: 'blockquote',
  button: 'button',
  caption: 'caption',
  code: 'code',
  dd: 'definition',
  del: 'deletion',
  details: 'group',
  dfn: 'term',
  dialog: 'dialog',
  dt: 'term',
  em: 'emphasis',
  fieldset: 'group',
  figure: 'figure',
  h1: 'heading',
  h2: 'heading',
  h3: 'heading',
  h4: 'heading',
  h5: 'heading',
  h6: 'heading',
  hr: 'separator',
  ins: 'insertion',
  li: 'listitem',
  main: 'main',
  math: 'math',
  menu: 'list',
  meter: 'meter',
  nav: 'navigation',
  ol: 'list',
  optgroup: 'group',
  option: 'option',
  output: 'status',
  p: 'paragraph',
  progress: 'progressbar',
  search: 'search',
  strong: 'strong',
  sub: 'subscript',
  summary: 'button',
  sup: 'superscript',
  table: 'table',
  tbody: 'rowgroup',
  td: 'cell',
  textarea: 'textbox',
  tfoot: 'rowgroup',
  thead: 'rowgroup',
  time: 'time',
  tr: 'row',
  ul: 'list',
};

/**
 * The accessible name, by the accessible name computation ('' when there is
 * none). A text field with nothing but a placeholder gets the placeholder, as
 * browsers do as a last resort; `nameSourceOf` says so, since it is no label.
 */
export function nameOf(el: Element): string {
  let name = '';
  try {
    name = computeAccessibleName(el).replace(/\s+/g, ' ').trim();
  } catch {
    name = '';
  }
  if (!name && (tagOf(el) === 'input' || tagOf(el) === 'textarea')) {
    name = (attr(el, 'placeholder') ?? '').replace(/\s+/g, ' ').trim();
  }
  return name;
}

/** The role assistive technology hears: the `role` attribute, else the element's own. */
export function roleOf(el: Element): string | null {
  const explicit = attr(el, 'role')?.trim().split(/\s+/)[0];
  if (explicit) return explicit;
  const tag = tagOf(el);
  switch (tag) {
    case 'a':
    case 'area':
      return el.hasAttribute('href') ? 'link' : null;
    case 'header':
      return insideSectioning(el) ? null : 'banner';
    case 'footer':
      return insideSectioning(el) ? null : 'contentinfo';
    case 'section':
      return nameOf(el) ? 'region' : null;
    case 'form':
      return nameOf(el) ? 'form' : null;
    case 'img': {
      const alt = attr(el, 'alt');
      return alt === '' ? 'presentation' : 'img';
    }
    case 'input': {
      const type = (attr(el, 'type') ?? 'text').toLowerCase();
      const role = type in INPUT_ROLES ? INPUT_ROLES[type]! : 'textbox';
      return role === 'textbox' && el.hasAttribute('list') ? 'combobox' : role;
    }
    case 'select':
      return el.hasAttribute('multiple') || Number(attr(el, 'size') ?? 1) > 1
        ? 'listbox'
        : 'combobox';
    case 'th': {
      const scope = (attr(el, 'scope') ?? '').toLowerCase();
      return scope === 'row' || scope === 'rowgroup' ? 'rowheader' : 'columnheader';
    }
    default:
      return PLAIN_ROLES[tag] ?? null;
  }
}

/** Roles whose name comes from their own text when nothing else names them. */
const NAME_FROM_CONTENT = new Set([
  'button',
  'cell',
  'checkbox',
  'columnheader',
  'heading',
  'link',
  'menuitem',
  'option',
  'radio',
  'row',
  'rowheader',
  'switch',
  'tab',
  'tooltip',
]);

export type NameSource =
  | 'aria-labelledby'
  | 'aria-label'
  | 'label'
  | 'alt'
  | 'legend'
  | 'caption'
  | 'figcaption'
  | 'value'
  | 'content'
  | 'title'
  | 'placeholder';

/** Where an element's accessible name comes from, in the computation's own order. */
export function nameSourceOf(el: Element): NameSource | null {
  if (!nameOf(el)) return null;
  const doc = el.ownerDocument;
  const by = attr(el, 'aria-labelledby');
  if (
    by &&
    by.split(/\s+/).some((id) => (doc.getElementById(id)?.textContent ?? '').trim() !== '')
  ) {
    return 'aria-labelledby';
  }
  if ((attr(el, 'aria-label') ?? '').trim()) return 'aria-label';
  const tag = tagOf(el);
  const labels = (el as HTMLInputElement).labels;
  if (labels && labels.length && Array.from(labels).some((l) => (l.textContent ?? '').trim())) {
    return 'label';
  }
  if ((tag === 'img' || tag === 'area') && (attr(el, 'alt') ?? '').trim()) return 'alt';
  if (tag === 'input') {
    const type = (attr(el, 'type') ?? 'text').toLowerCase();
    if (type === 'image' && (attr(el, 'alt') ?? '').trim()) return 'alt';
    if (['button', 'submit', 'reset'].includes(type)) return 'value';
  }
  const child = (name: string) =>
    Array.from(el.children).find((c) => tagOf(c) === name && (c.textContent ?? '').trim());
  if (tag === 'fieldset' && child('legend')) return 'legend';
  if (tag === 'table' && child('caption')) return 'caption';
  if (tag === 'figure' && child('figcaption')) return 'figcaption';
  const role = roleOf(el);
  if (role && NAME_FROM_CONTENT.has(role) && (el.textContent ?? '').trim()) return 'content';
  if ((attr(el, 'title') ?? '').trim()) return 'title';
  if ((attr(el, 'placeholder') ?? '').trim()) return 'placeholder';
  return 'content';
}

/** Inside a `<details>` that is closed (its summary stays visible). */
function inClosedDetails(el: Element): boolean {
  for (let p = el.parentElement, child = el; p; child = p, p = p.parentElement) {
    if (tagOf(p) !== 'details' || p.hasAttribute('open')) continue;
    const summary = Array.from(p.children).find((c) => tagOf(c) === 'summary');
    if (child !== summary) return true;
  }
  return false;
}

/** Rendered: it has a box, is not `visibility: hidden` and is not in closed or skipped content. */
export function isRendered(el: Element): boolean {
  const view = viewOf(el);
  if (!view) return false;
  if (el.getClientRects().length === 0) return false;
  // Closed <details> and `content-visibility: hidden` keep boxes in some engines.
  if (typeof el.checkVisibility === 'function' && !el.checkVisibility()) return false;
  if (inClosedDetails(el)) return false;
  return view.getComputedStyle(el).visibility === 'visible';
}

/** In the accessibility tree: rendered, and not under `aria-hidden="true"`, `hidden` or `inert`. */
export function isExposed(el: Element): boolean {
  if (el.closest('[aria-hidden="true"], [inert]')) return false;
  const view = viewOf(el);
  if (!view || inClosedDetails(el)) return false;
  for (let p: Element | null = el; p; p = p.parentElement) {
    const style = view.getComputedStyle(p);
    if (style.display === 'none') return false;
  }
  return view.getComputedStyle(el).visibility !== 'hidden';
}

export interface Heading {
  level: number;
  text: string;
  tag: string;
}

/** The heading outline a screen reader lists: every exposed heading, in document order. */
export function headingsOf(doc: Document): Heading[] {
  const found = Array.from(
    Document.prototype.querySelectorAll.call(doc, 'h1, h2, h3, h4, h5, h6, [role="heading"]'),
  );
  return found
    .filter((el) => roleOf(el) === 'heading' && isExposed(el))
    .map((el) => {
      const tag = tagOf(el);
      const aria = Number(attr(el, 'aria-level'));
      const level = aria >= 1 ? aria : /^h[1-6]$/.test(tag) ? Number(tag[1]) : 2;
      return { level, text: nameOf(el), tag };
    });
}

export const LANDMARK_ROLES = [
  'banner',
  'navigation',
  'main',
  'complementary',
  'contentinfo',
  'region',
  'form',
  'search',
];

export interface Landmark {
  role: string;
  tag: string;
  name: string;
}

/** The page's landmarks, in document order. */
export function landmarksOf(doc: Document): Landmark[] {
  const found = Array.from(
    Document.prototype.querySelectorAll.call(
      doc,
      'header, nav, main, aside, footer, section, form, search, [role]',
    ),
  );
  const out: Landmark[] = [];
  for (const el of found) {
    const role = roleOf(el);
    if (!role || !LANDMARK_ROLES.includes(role) || !isExposed(el)) continue;
    out.push({ role, tag: tagOf(el), name: nameOf(el) });
  }
  return out;
}

const FOCUSABLE =
  'a[href], area[href], button, input, select, textarea, summary, iframe, audio[controls], video[controls], [contenteditable], [tabindex]';

function tabIndexOf(el: Element): number | null {
  const raw = attr(el, 'tabindex');
  if (raw === null || !/^\s*-?\d+\s*$/.test(raw)) return null;
  return Number(raw);
}

/** Can take focus at all (by click or script): a native control or anything with a `tabindex`. */
export function isFocusable(el: Element): boolean {
  if (!el.matches(FOCUSABLE)) return false;
  const tag = tagOf(el);
  if (tag === 'input' && (attr(el, 'type') ?? '').toLowerCase() === 'hidden') return false;
  if (tag === 'summary') {
    const parent = el.parentElement;
    const first = parent && Array.from(parent.children).find((c) => tagOf(c) === 'summary');
    if (!parent || tagOf(parent) !== 'details' || first !== el) return tabIndexOf(el) !== null;
  }
  if (el.matches(':disabled') || el.closest('[inert]')) return false;
  return isRendered(el);
}

/** Reached with the Tab key: focusable, and its `tabindex` is not negative. */
export function isTabbable(el: Element): boolean {
  return isFocusable(el) && (tabIndexOf(el) ?? 0) >= 0;
}

/**
 * The order the Tab key visits the page: positive `tabindex` values first,
 * smallest first, then everything else in document order.
 */
export function tabOrderOf(doc: Document): Element[] {
  const all = Array.from(Document.prototype.querySelectorAll.call(doc, FOCUSABLE)).filter(
    isTabbable,
  );
  const positive = all
    .map((el, i) => ({ el, i, t: tabIndexOf(el) ?? 0 }))
    .filter((x) => x.t > 0)
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map((x) => x.el);
  return [...positive, ...all.filter((el) => (tabIndexOf(el) ?? 0) === 0)];
}
