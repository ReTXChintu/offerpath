/**
 * Reads a learner's page from a real browser engine (docs/learn.md, "Pages
 * in a real browser engine").
 *
 * The page is rendered in hidden `<iframe srcdoc>` frames, one per viewport
 * size a check asks for, so media queries, flexbox and grid do what they do
 * in a browser. Each frame is sandboxed with `allow-same-origin` only and the
 * document carries its own policy (`files.ts`): no script, event handler or
 * `javascript:` address runs in it, and it loads nothing. This trusted code
 * reads the frame's document, computed styles and boxes from outside.
 *
 * It runs in the app's page (the desktop webview and the web app), and, as
 * the same code, inside the browser `plugins:verify` and the tests drive.
 */
import {
  headingsOf,
  isExposed,
  isFocusable,
  isRendered,
  isTabbable,
  landmarksOf,
  nameOf,
  nameSourceOf,
  roleOf,
  tabOrderOf,
  type NameSource,
} from './a11y';
import { blend, contrastRatio, isLargeText, parseColor, showColor, type Rgba } from './color';
import {
  buildPageDocument,
  PAGE_HEIGHT,
  PAGE_MARK_ATTR,
  PAGE_SANDBOX,
  PAGE_WIDTHS,
  type PageSource,
} from './files';
import type { PageHost } from './ops';
import { PAGE_STATE_ATTR, PageStates, type SystemSettings } from './states';

export interface ViewOptions {
  /** The viewport's width in CSS pixels (1280 when not given). */
  width?: number;
  height?: number;
  /** `style`: a pseudo-element, e.g. `::before`. */
  pseudo?: string;
  /**
   * Look inside a `<template>`'s content instead of the document (a selector
   * for the template). What is in there is parsed but not rendered.
   */
  template?: string;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
  top: number;
  left: number;
  right: number;
  bottom: number;
}

export interface ElementInfo {
  tag: string;
  id: string;
  classes: string[];
  attrs: Record<string, string>;
  /** Its text, with runs of white space as one space. */
  text: string;
  role: string | null;
  /** The accessible name ('' when it has none). */
  name: string;
  nameFrom: NameSource | null;
  box: Box;
  /** Rendered: it has a box and is not `visibility: hidden`. */
  visible: boolean;
  /** In the accessibility tree. */
  exposed: boolean;
  focusable: boolean;
  /** Reached with the Tab key. */
  tabbable: boolean;
  parent: string | null;
  children: string[];
}

export interface RuleInfo {
  selector: string;
  /** With CSS nesting: the selectors of the rules around this one, outermost first. */
  within: string[];
  /** Longhand property → value, as the browser parsed them. */
  declarations: Record<string, string>;
  important: string[];
  /** The declarations as text (shorthands as written, when the browser keeps them). */
  text: string;
  /** The `@media` conditions around the rule, outermost first. */
  media: string[];
  supports: string[];
  container: string[];
  /** The cascade layer (`a.b` for a nested one), or null for unlayered rules. */
  layer: string | null;
  /** `styles.css` for the step's CSS file, `page` for a `<style>` in the HTML. */
  file: string;
}

interface View {
  frame: HTMLIFrameElement;
  doc: Document;
  win: Window;
  /** Forced states and emulated system settings, made when a check first asks. */
  states: PageStates | null;
}

const LOAD_TIMEOUT_MS = 6_000;
const MAX_ELEMENTS = 400;
const WHITE: Rgba = { r: 255, g: 255, b: 255, a: 1 };

const round = (n: number) => Math.round(n * 100) / 100;
const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();
const kebab = (prop: string) =>
  prop.startsWith('--') ? prop : prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const kindOf = (value: unknown) => Object.prototype.toString.call(value).slice(8, -1);
const isOptions = (value: unknown): value is ViewOptions =>
  !!value && typeof value === 'object' && !Array.isArray(value);

// Read through the prototypes: a page's `<img name="querySelectorAll">` or
// `<input name="getAttribute">` can't stand in for the real thing.
const queryAll = (root: Document | DocumentFragment, selector: string): Element[] => {
  try {
    const all =
      root.nodeType === 11
        ? DocumentFragment.prototype.querySelectorAll.call(root, selector)
        : Document.prototype.querySelectorAll.call(root, selector);
    return Array.from(all).filter((el) => !Element.prototype.hasAttribute.call(el, PAGE_MARK_ATTR));
  } catch {
    throw new Error(`"${selector}" is not a selector the browser understands.`);
  }
};
const getAttr = (el: Element, name: string): string | null =>
  Element.prototype.getAttribute.call(el, name);
const textOf = (el: Element): string =>
  squash(Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!.get!.call(el) as string);
const rootOf = (doc: Document): HTMLElement =>
  Object.getOwnPropertyDescriptor(Document.prototype, 'documentElement')!.get!.call(
    doc,
  ) as HTMLElement;

/** Waits until a new frame's viewport has the width it was given. */
async function settle(frame: HTMLIFrameElement, win: Window, width: number): Promise<void> {
  for (let i = 0; i < 40; i++) {
    // Reading a box makes the app lay out, which sizes the frame.
    frame.getBoundingClientRect();
    if (win.innerWidth === width) return;
    await new Promise((r) => setTimeout(r, 10));
  }
}

function boxOf(el: Element): Box {
  const r = Element.prototype.getBoundingClientRect.call(el);
  return {
    x: round(r.x),
    y: round(r.y),
    width: round(r.width),
    height: round(r.height),
    top: round(r.top),
    left: round(r.left),
    right: round(r.right),
    bottom: round(r.bottom),
  };
}

function infoOf(el: Element): ElementInfo {
  const attrs: Record<string, string> = {};
  for (const name of Element.prototype.getAttributeNames.call(el)) {
    if (name === PAGE_STATE_ATTR) continue;
    attrs[name] = getAttr(el, name) ?? '';
  }
  const parent = el.parentElement;
  return {
    tag: el.localName,
    id: attrs.id ?? '',
    classes: (attrs.class ?? '').split(/\s+/).filter(Boolean),
    attrs,
    text: textOf(el).slice(0, 2000),
    role: roleOf(el),
    name: nameOf(el),
    nameFrom: nameSourceOf(el),
    box: boxOf(el),
    visible: isRendered(el),
    exposed: isExposed(el),
    focusable: isFocusable(el),
    tabbable: isTabbable(el),
    parent: parent ? parent.localName : null,
    children: Array.from(el.children)
      .filter((c) => !c.hasAttribute(PAGE_MARK_ATTR))
      .map((c) => c.localName),
  };
}

export class PageReader implements PageHost {
  private html: string | null = null;
  private compiled = false;
  private stage: HTMLElement | null = null;
  private views = new Map<string, Promise<View>>();
  private canvas: CanvasRenderingContext2D | null = null;

  constructor(private readonly host: Document) {}

  async open(source: PageSource): Promise<void> {
    await this.close();
    this.html = buildPageDocument(source);
    this.compiled = source.compiled === true;
  }

  async close(): Promise<void> {
    this.html = null;
    this.views.clear();
    this.stage?.remove();
    this.stage = null;
  }

  /** The frame for a viewport size, made on first use and kept for the run. */
  private view(options: ViewOptions | undefined): Promise<View> {
    const html = this.html;
    if (html === null) return Promise.reject(new Error('No page is open.'));
    const width = Math.round(Math.min(4000, Math.max(120, options?.width ?? PAGE_WIDTHS.desktop)));
    const height = Math.round(Math.min(4000, Math.max(120, options?.height ?? PAGE_HEIGHT)));
    const key = `${width}x${height}`;
    let view = this.views.get(key);
    if (!view) {
      view = this.render(html, width, height);
      this.views.set(key, view);
    }
    return view;
  }

  private render(html: string, width: number, height: number): Promise<View> {
    const host = this.host;
    if (!this.stage) {
      const stage = host.createElement('div');
      stage.setAttribute('aria-hidden', 'true');
      stage.setAttribute(PAGE_MARK_ATTR, 'pages');
      stage.style.cssText =
        'position:fixed;left:-100000px;top:0;width:0;height:0;overflow:visible;pointer-events:none;';
      host.body.appendChild(stage);
      this.stage = stage;
    }
    const frame = host.createElement('iframe');
    // The sandbox goes on before the document and before the frame is in the page.
    frame.setAttribute('sandbox', PAGE_SANDBOX);
    frame.setAttribute('tabindex', '-1');
    frame.setAttribute('title', 'The page being checked');
    frame.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;border:0;visibility:hidden;`;
    frame.srcdoc = html;
    const stage = this.stage;
    return new Promise<View>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('The page did not finish loading.')),
        LOAD_TIMEOUT_MS,
      );
      frame.addEventListener(
        'load',
        () => {
          clearTimeout(timer);
          const doc = frame.contentDocument;
          const win = frame.contentWindow;
          if (!doc || !win) {
            reject(new Error('The page could not be read.'));
            return;
          }
          // The policy is in force once parsed; taking its element out leaves the
          // document exactly as the learner wrote it (`head > :first-child` is theirs).
          for (const added of Array.from(
            Document.prototype.querySelectorAll.call(doc, `meta[${PAGE_MARK_ATTR}]`),
          )) {
            added.remove();
          }
          // A new frame gets its viewport's size with the app's next layout. Until
          // then viewport units (vw, vh) and media queries would answer for no size.
          const view: View = { frame, doc, win, states: null };
          // Compiled CSS (Tailwind) uses `prefers-*` and `hover` media queries everywhere:
          // its checks must not depend on how this computer is set up.
          if (this.compiled) this.states(view).emulate({});
          void settle(frame, win, width).then(() => resolve(view));
        },
        { once: true },
      );
      stage.appendChild(frame);
    });
  }

  private states(view: View): PageStates {
    return (view.states ??= new PageStates(
      view.doc,
      this.sheets(view).map((s) => s.sheet),
    ));
  }

  /** Where a question looks: the document, or the content of the template it names. */
  private root(view: View, options: ViewOptions | undefined): Document | DocumentFragment {
    if (!options?.template) return view.doc;
    const template = queryAll(view.doc, options.template)[0] as HTMLTemplateElement | undefined;
    if (!template || template.localName !== 'template' || !template.content) {
      throw new Error(`The page has no <template> that matches "${options.template}".`);
    }
    return template.content;
  }

  /** Any CSS colour as red, green, blue and alpha (the browser converts what the parser can't). */
  private rgba(value: string): Rgba | null {
    const parsed = parseColor(value);
    if (parsed) return parsed;
    if (!this.canvas) {
      const canvas = this.host.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      this.canvas = canvas.getContext('2d', { willReadFrequently: true });
    }
    const g = this.canvas;
    if (!g) return null;
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = '#000';
    g.fillStyle = value;
    g.fillRect(0, 0, 1, 1);
    const [r, gr, b, a] = g.getImageData(0, 0, 1, 1).data;
    return { r: r ?? 0, g: gr ?? 0, b: b ?? 0, a: (a ?? 255) / 255 };
  }

  private contrast(view: View, el: Element) {
    const { win } = view;
    const layers: Rgba[] = [];
    let image = false;
    for (let p: Element | null = el; p; p = p.parentElement) {
      const style = win.getComputedStyle(p);
      if (style.backgroundImage !== 'none') image = true;
      const colour = this.rgba(style.backgroundColor);
      if (colour && colour.a > 0) {
        layers.push(colour);
        if (colour.a >= 1) break;
      }
    }
    let background = WHITE;
    for (const layer of layers.reverse()) background = blend(layer, background);
    const style = win.getComputedStyle(el);
    const text = blend(this.rgba(style.color) ?? { r: 0, g: 0, b: 0, a: 1 }, background);
    const fontSize = parseFloat(style.fontSize) || 16;
    const fontWeight = Number(style.fontWeight) || 400;
    const large = isLargeText(fontSize, fontWeight);
    const ratio = Math.round(contrastRatio(text, background) * 100) / 100;
    return {
      ratio,
      color: showColor(text),
      background: showColor(background),
      fontSize: round(fontSize),
      fontWeight,
      large,
      /** WCAG AA: 4.5:1, or 3:1 for large text. */
      aa: ratio >= (large ? 3 : 4.5),
      aaa: ratio >= (large ? 4.5 : 7),
      /** A background image or gradient is behind the text: the ratio only counts the colours. */
      image,
    };
  }

  private sheets(view: View): { sheet: CSSStyleSheet; file: string }[] {
    const all = Object.getOwnPropertyDescriptor(Document.prototype, 'styleSheets')!.get!.call(
      view.doc,
    ) as StyleSheetList;
    return Array.from(all).map((sheet) => ({
      sheet: sheet as CSSStyleSheet,
      file: (sheet.ownerNode as Element | null)?.getAttribute?.('data-file') ?? 'page',
    }));
  }

  /** Walks every rule of the page's style sheets with the at-rules around it. */
  private walk(
    view: View,
    visit: (
      rule: CSSRule,
      kind: string,
      context: {
        file: string;
        media: string[];
        supports: string[];
        container: string[];
        layer: string | null;
        within: string[];
      },
    ) => void,
  ) {
    const each = (rules: CSSRuleList, context: Parameters<typeof visit>[2]) => {
      for (const rule of Array.from(rules)) {
        const kind = kindOf(rule);
        visit(rule, kind, context);
        const inner = (rule as CSSGroupingRule).cssRules as CSSRuleList | undefined;
        if (!inner || kind === 'CSSKeyframesRule') continue;
        const next = { ...context };
        if (kind === 'CSSMediaRule') {
          next.media = [...context.media, (rule as CSSMediaRule).conditionText];
        } else if (kind === 'CSSSupportsRule') {
          next.supports = [...context.supports, (rule as CSSSupportsRule).conditionText];
        } else if (kind === 'CSSContainerRule') {
          next.container = [...context.container, (rule as CSSContainerRule).conditionText];
        } else if (kind === 'CSSLayerBlockRule') {
          const name = (rule as CSSLayerBlockRule).name || '(anonymous)';
          next.layer = context.layer ? `${context.layer}.${name}` : name;
        } else if (kind === 'CSSStyleRule') {
          next.within = [...context.within, (rule as CSSStyleRule).selectorText];
        }
        each(inner, next);
      }
    };
    for (const { sheet, file } of this.sheets(view)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      each(rules, { file, media: [], supports: [], container: [], layer: null, within: [] });
    }
  }

  private static declarations(style: CSSStyleDeclaration) {
    const declarations: Record<string, string> = {};
    const important: string[] = [];
    for (let i = 0; i < style.length; i++) {
      const prop = style.item(i);
      declarations[prop] = style.getPropertyValue(prop).trim();
      if (style.getPropertyPriority(prop) === 'important') important.push(prop);
    }
    return { declarations, important, text: style.cssText };
  }

  private rules(view: View): RuleInfo[] {
    const out: RuleInfo[] = [];
    this.walk(view, (rule, kind, context) => {
      if (kind !== 'CSSStyleRule') return;
      const styleRule = rule as CSSStyleRule;
      out.push({
        selector: styleRule.selectorText,
        within: context.within,
        ...PageReader.declarations(styleRule.style),
        media: context.media,
        supports: context.supports,
        container: context.container,
        layer: context.layer,
        file: context.file,
      });
    });
    return out;
  }

  private keyframes(view: View) {
    const out: {
      name: string;
      steps: { key: string; declarations: Record<string, string> }[];
      media: string[];
      file: string;
    }[] = [];
    this.walk(view, (rule, kind, context) => {
      if (kind !== 'CSSKeyframesRule') return;
      const frames = rule as CSSKeyframesRule;
      out.push({
        name: frames.name,
        steps: Array.from(frames.cssRules).map((step) => ({
          key: (step as CSSKeyframeRule).keyText,
          declarations: PageReader.declarations((step as CSSKeyframeRule).style).declarations,
        })),
        media: context.media,
        file: context.file,
      });
    });
    return out;
  }

  /** Cascade layers in the order the page declares them (later wins). */
  private layers(view: View): string[] {
    const out: string[] = [];
    const add = (name: string) => {
      if (name && !out.includes(name)) out.push(name);
    };
    this.walk(view, (rule, kind, context) => {
      const prefix = context.layer ? `${context.layer}.` : '';
      if (kind === 'CSSLayerStatementRule') {
        for (const name of (rule as CSSLayerStatementRule).nameList) add(prefix + name);
      } else if (kind === 'CSSLayerBlockRule') {
        add(prefix + ((rule as CSSLayerBlockRule).name || '(anonymous)'));
      }
    });
    return out;
  }

  private docInfo(view: View) {
    const { doc } = view;
    const root = rootOf(doc);
    const get = <T>(name: string) =>
      Object.getOwnPropertyDescriptor(Document.prototype, name)!.get!.call(doc) as T;
    const tags = (el: Element | null) =>
      el
        ? Array.from(el.children)
            .filter((c) => !c.hasAttribute(PAGE_MARK_ATTR))
            .map((c) => c.localName)
        : [];
    const doctype = get<DocumentType | null>('doctype');
    return {
      /** `html` for `<!doctype html>`, null without one (a srcdoc frame never falls into quirks mode). */
      doctype: doctype ? doctype.name : null,
      lang: getAttr(root, 'lang') ?? '',
      dir: getAttr(root, 'dir') ?? '',
      title: squash(get<string>('title')),
      head: tags(get<Element | null>('head')),
      body: tags(get<Element | null>('body')),
      /** The viewport and how far the page scrolls: wider than the viewport means sideways scrolling. */
      width: root.clientWidth,
      height: root.clientHeight,
      scrollWidth: root.scrollWidth,
      scrollHeight: root.scrollHeight,
    };
  }

  private topAt(view: View, el: Element) {
    const { doc, win } = view;
    const before = { x: win.scrollX, y: win.scrollY };
    let r = el.getBoundingClientRect();
    const root = rootOf(doc);
    if (r.bottom < 0 || r.top > root.clientHeight || r.right < 0 || r.left > root.clientWidth) {
      el.scrollIntoView({ block: 'center', inline: 'center' });
      r = el.getBoundingClientRect();
    }
    const top = Document.prototype.elementFromPoint.call(
      doc,
      r.left + r.width / 2,
      r.top + r.height / 2,
    );
    win.scrollTo(before.x, before.y);
    if (!top) return null;
    // `self`: nothing covers the element's middle; `inside`: something of its own does.
    return { ...infoOf(top), self: top === el, inside: el.contains(top) };
  }

  private validity(el: Element, value: unknown) {
    const control = el as HTMLInputElement;
    if (typeof control.checkValidity !== 'function' || !control.validity) {
      throw new Error(`<${el.localName}> is not a form control.`);
    }
    if (typeof value === 'boolean') control.checked = value;
    else if (typeof value === 'string' || typeof value === 'number') control.value = String(value);
    const v = control.validity;
    return {
      valid: control.checkValidity(),
      willValidate: control.willValidate,
      valueMissing: v.valueMissing,
      typeMismatch: v.typeMismatch,
      patternMismatch: v.patternMismatch,
      tooShort: v.tooShort,
      tooLong: v.tooLong,
      rangeUnderflow: v.rangeUnderflow,
      rangeOverflow: v.rangeOverflow,
      stepMismatch: v.stepMismatch,
      badInput: v.badInput,
    };
  }

  async call(op: string, args: unknown[]): Promise<unknown> {
    const last = args[args.length - 1];
    const options = isOptions(last) ? last : undefined;
    const view = await this.view(options);
    const { win } = view;
    // Lay out the app and the page first: computed styles alone don't, and a
    // style in viewport units needs the frame's real size.
    view.frame.getBoundingClientRect();
    rootOf(view.doc).getBoundingClientRect();
    const doc = this.root(view, options);
    const selector = args[0];
    const first = () => queryAll(doc, String(selector))[0] ?? null;
    switch (op) {
      case 'count':
        return queryAll(doc, String(selector)).length;
      case 'el': {
        const el = first();
        return el ? infoOf(el) : null;
      }
      case 'all':
        return queryAll(doc, String(selector)).slice(0, MAX_ELEMENTS).map(infoOf);
      case 'text': {
        const el = first();
        return el ? textOf(el) : null;
      }
      case 'texts':
        return queryAll(doc, String(selector)).slice(0, MAX_ELEMENTS).map(textOf);
      case 'attr': {
        const el = first();
        return el ? getAttr(el, String(args[1])) : null;
      }
      case 'attrs':
        return queryAll(doc, String(selector))
          .slice(0, MAX_ELEMENTS)
          .map((el) => getAttr(el, String(args[1])));
      case 'style':
      case 'styles': {
        const read = (el: Element) => {
          const style = win.getComputedStyle(el, options?.pseudo ?? null);
          const one = (prop: unknown) => style.getPropertyValue(kebab(String(prop))).trim();
          if (!Array.isArray(args[1])) return one(args[1]);
          return Object.fromEntries((args[1] as unknown[]).map((p) => [String(p), one(p)]));
        };
        if (op === 'styles')
          return queryAll(doc, String(selector)).slice(0, MAX_ELEMENTS).map(read);
        const el = first();
        return el ? read(el) : null;
      }
      case 'box': {
        const el = first();
        return el ? boxOf(el) : null;
      }
      case 'boxes':
        return queryAll(doc, String(selector)).slice(0, MAX_ELEMENTS).map(boxOf);
      case 'topAt': {
        const el = first();
        return el ? this.topAt(view, el) : null;
      }
      case 'scrollTo':
        win.scrollTo(0, Number(selector) || 0);
        return round(win.scrollY);
      case 'name': {
        const el = first();
        return el ? nameOf(el) : null;
      }
      case 'role': {
        const el = first();
        return el ? roleOf(el) : null;
      }
      case 'outline':
        return headingsOf(view.doc);
      case 'landmarks':
        return landmarksOf(view.doc);
      case 'tabOrder':
        return tabOrderOf(view.doc).slice(0, MAX_ELEMENTS).map(infoOf);
      case 'contrast': {
        const el = first();
        return el ? this.contrast(view, el) : null;
      }
      case 'doc':
        return this.docInfo(view);
      case 'rules':
        return this.rules(view);
      case 'keyframes':
        return this.keyframes(view);
      case 'layers':
        return this.layers(view);
      case 'setAttr': {
        const found = queryAll(doc, String(selector));
        const value = args[2];
        for (const el of found) {
          if (value === null || value === undefined || isOptions(value)) {
            Element.prototype.removeAttribute.call(el, String(args[1]));
          } else Element.prototype.setAttribute.call(el, String(args[1]), String(value));
        }
        view.states?.settle();
        return found.length;
      }
      case 'force': {
        // `force('.btn', 'hover')`, `force('.btn', ['hover', 'active'])`, `force('.btn', null)`.
        const el = first();
        if (el) this.states(view).force(el, isOptions(args[1]) ? null : args[1]);
        return !!el;
      }
      case 'emulate':
        this.states(view).emulate((isOptions(args[0]) ? args[0] : {}) as SystemSettings);
        return null;
      case 'validity': {
        const el = first();
        return el
          ? this.validity(el, args.length > 1 && !isOptions(args[1]) ? args[1] : undefined)
          : null;
      }
      default:
        throw new Error(`The page reader has no "${op}".`);
    }
  }
}
