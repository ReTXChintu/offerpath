/**
 * States a check can't produce by itself (docs/learn.md, "Pages in a real
 * browser engine"): nobody hovers a hidden frame, and the system's dark mode
 * and reduced motion are the computer's own. Reading the rule from the CSSOM
 * proves that it is there, not that it wins, so `force` and `emulate` make
 * the browser apply it: they edit the frame's style sheets from outside.
 * `:hover` becomes `:is(:hover, [data-offerpath-state~="hover"])`, which has
 * the same specificity, and `(prefers-color-scheme: dark)` becomes a
 * condition that is always true or always false. The cascade stays the browser's.
 */

/** Lists the states forced on an element. */
export const PAGE_STATE_ATTR = 'data-offerpath-state';

const STATES = [
  'hover',
  'active',
  'focus',
  'focus-visible',
  'focus-within',
  'user-invalid',
] as const;
export type PageState = (typeof STATES)[number];
const isState = (value: string): value is PageState =>
  (STATES as readonly string[]).includes(value);

/** The system settings a page's media queries ask about. */
export interface SystemSettings {
  /** `prefers-color-scheme` (light when not given). */
  scheme?: 'light' | 'dark';
  /** `prefers-reduced-motion` (no-preference when not given). */
  motion?: 'reduce' | 'no-preference';
  /** `prefers-contrast` (no-preference when not given). */
  contrast?: 'more' | 'less' | 'no-preference';
  /** What the main pointer is: a mouse can hover and is fine (the default), a finger is neither. */
  pointer?: 'mouse' | 'touch';
}

const YES = '(min-width: 0px)';
const NO = '(max-width: 0px) and (min-width: 1px)';

/**
 * A media query with the system's features answered by `settings` instead of
 * by the computer; with `only`, just the features it names.
 */
export function emulateMedia(query: string, settings: SystemSettings, only?: string[]): string {
  const touch = settings.pointer === 'touch';
  const values: Record<string, string> = {
    'prefers-color-scheme': settings.scheme ?? 'light',
    'prefers-reduced-motion': settings.motion ?? 'no-preference',
    'prefers-contrast': settings.contrast ?? 'no-preference',
    hover: touch ? 'none' : 'hover',
    'any-hover': touch ? 'none' : 'hover',
    pointer: touch ? 'coarse' : 'fine',
    'any-pointer': touch ? 'coarse' : 'fine',
  };
  return query.replace(/\(\s*([a-z-]+)\s*(?::\s*([a-z-]+)\s*)?\)/gi, (all, name, value) => {
    const feature = String(name).toLowerCase();
    const now = values[feature];
    if (now === undefined || (only && !only.includes(feature))) return all;
    // Without a value the feature asks "is there one": `(hover)`, `(prefers-reduced-motion)`.
    const yes =
      value === undefined
        ? now !== 'none' && now !== 'no-preference'
        : now === String(value).toLowerCase();
    // In brackets of its own, so `not (…)` and `(…) and (…)` keep their meaning.
    return yes ? YES : `(${NO})`;
  });
}

/** A selector in which a forced state counts like the real one. Escaped names (`.hover\:flex`) stay. */
export function forceableSelector(selector: string): string {
  return selector.replace(/\\[\s\S]|::?[a-z-]+/gi, (part) => {
    const name = part.slice(1).toLowerCase();
    return part[0] === ':' && isState(name)
      ? `:is(:${name}, [${PAGE_STATE_ATTR}~="${name}"])`
      : part;
  });
}

/**
 * The live preview's dark mode: `prefers-color-scheme` answers for the switch
 * above the preview, in every engine. Hover, motion and the rest stay the
 * person's own. Call it on each `load` of the preview's frame.
 */
export function emulateScheme(doc: Document, scheme: 'light' | 'dark'): void {
  new PageStates(doc, Array.from(doc.styleSheets)).emulate({ scheme }, ['prefers-color-scheme']);
}

const kindOf = (value: unknown) => Object.prototype.toString.call(value).slice(8, -1);

export class PageStates {
  private readonly media: { list: MediaList; text: string }[] = [];
  private readonly rules: CSSStyleRule[] = [];
  private forceable = false;

  constructor(
    private readonly doc: Document,
    sheets: CSSStyleSheet[],
  ) {
    const each = (rules: CSSRuleList) => {
      for (const rule of Array.from(rules)) {
        const kind = kindOf(rule);
        if (kind === 'CSSMediaRule') {
          const list = (rule as CSSMediaRule).media;
          this.media.push({ list, text: list.mediaText });
        } else if (kind === 'CSSStyleRule') this.rules.push(rule as CSSStyleRule);
        const inner = (rule as CSSGroupingRule).cssRules as CSSRuleList | undefined;
        if (inner && kind !== 'CSSKeyframesRule') each(inner);
      }
    };
    for (const sheet of sheets) {
      try {
        each(sheet.cssRules);
      } catch {
        // A sheet that can't be read has no rules here (nothing loads by address).
      }
    }
  }

  /** Answers the page's media queries about the system; what is not given is the default. */
  emulate(settings: SystemSettings, only?: string[]): void {
    for (const { list, text } of this.media) {
      const next = emulateMedia(text, settings, only);
      if (list.mediaText !== next) list.mediaText = next;
    }
    this.settle();
  }

  /**
   * Puts an element in one or more states, as a person would: its ancestors
   * are hovered (and have focus within) too, so `group-hover` works.
   * `null` ends every forced state on the page.
   */
  force(el: Element, states: unknown): void {
    if (!this.forceable) {
      this.forceable = true;
      for (const rule of this.rules) {
        const next = forceableSelector(rule.selectorText);
        if (next !== rule.selectorText) rule.selectorText = next;
      }
    }
    for (const old of Array.from(this.doc.querySelectorAll(`[${PAGE_STATE_ATTR}]`)))
      old.removeAttribute(PAGE_STATE_ATTR);
    const wanted = (Array.isArray(states) ? states : [states])
      .filter((s) => s !== null && s !== undefined)
      .map(String);
    for (const state of wanted) {
      if (!isState(state))
        throw new Error(`"${state}" can't be forced. There are: ${STATES.join(', ')}.`);
    }
    if (wanted.length) {
      const own = new Set(wanted);
      if (own.has('focus-visible')) own.add('focus');
      if (own.has('active')) own.add('hover');
      const above = new Set<string>();
      if (own.has('hover')) above.add('hover');
      if (own.has('active')) above.add('active');
      if (own.has('focus') || own.has('focus-within')) {
        own.add('focus-within');
        above.add('focus-within');
      }
      el.setAttribute(PAGE_STATE_ATTR, [...own].join(' '));
      for (let p = el.parentElement; p && above.size; p = p.parentElement)
        p.setAttribute(PAGE_STATE_ATTR, [...above].join(' '));
    }
    this.settle();
  }

  /** Ends running transitions, so the next question reads where they lead, not where they start. */
  settle(): void {
    this.doc.documentElement.getBoundingClientRect();
    for (const animation of this.doc.getAnimations?.() ?? []) {
      if (kindOf(animation) === 'CSSTransition') animation.finish();
    }
  }
}
