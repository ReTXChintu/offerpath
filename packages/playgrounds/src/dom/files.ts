/**
 * The page a `dom` step is about: which files the editor holds, which the
 * step ships, and the one HTML document the browser renders (docs/learn.md,
 * "Pages in a real browser engine"). Pure: no DOM, so the runner, the live
 * preview, `plugins:verify` and the tests all build the same document.
 */

/** One file of a page step: `index.html`, `styles.css`, or a script Tailwind only reads (`badge.js`). */
export interface PageFile {
  name: string;
  text: string;
}

/** What a step renders: the HTML, the CSS that goes with it (null when the step has none). */
export interface PageSource {
  html: string;
  css: string | null;
  /** The files in the editor, in order (what the learner wrote). */
  files: PageFile[];
  /** The step's other files that are neither the page nor its CSS nor settings (`.json`), when it has any. */
  given?: PageFile[];
  /** The CSS was made by a compiler (Tailwind): the reader then starts from fixed system settings. */
  compiled?: boolean;
}

/** What a page step needs from a step: its language and its extra files. */
export interface PageStepLike {
  lang?: string;
  extra?: Record<string, string>;
}

export const HTML_FILE = 'index.html';
export const CSS_FILE = 'styles.css';
/** The name of a step's one script file without a marker line. It is read as text, never run in the page. */
export const SCRIPT_FILE = 'component.js';

/**
 * A file marker line, as the Testing and Next.js plugins write them
 * (`// ==== file: name ====`), also as an HTML or a CSS comment so the
 * buffer still reads as a page: `<!-- ==== file: index.html ==== -->`,
 * `/* ==== file: styles.css ==== *\/`.
 */
export const PAGE_FILE_MARK =
  /^[ \t]*(?:\/\/|\/\*|<!--)[ \t]*==== file: (.+?) ====[ \t]*(?:\*\/|-->)?[ \t]*$/;

export type PageLang = 'html' | 'css' | 'jsx';

/** A file's language by its name. */
export function pageFileLang(name: string): PageLang {
  if (/\.css$/i.test(name)) return 'css';
  return /\.[cm]?[jt]sx?$/i.test(name) ? 'jsx' : 'html';
}

/** The marker line that starts a file in a buffer with several. */
export function pageFileMark(name: string): string {
  const lang = pageFileLang(name);
  if (lang === 'css') return `/* ==== file: ${name} ==== */`;
  return lang === 'jsx' ? `// ==== file: ${name} ====` : `<!-- ==== file: ${name} ==== -->`;
}

/** The file a buffer without markers is: the step's language, else what the step lacks. */
export function defaultPageFile(step: PageStepLike): string {
  if (step.lang === 'css') return CSS_FILE;
  if (step.lang === 'html') return HTML_FILE;
  if (step.lang === 'javascript' || step.lang === 'jsx') return SCRIPT_FILE;
  return step.extra?.[HTML_FILE] !== undefined ? CSS_FILE : HTML_FILE;
}

/**
 * The editor's buffer as files: one file, or each part after its marker line.
 * Lossless with `joinPageFiles`: a file's text comes back exactly, so the
 * editor can show one file per tab while the draft stays one buffer.
 */
export function splitPageFiles(code: string, fallbackName: string = HTML_FILE): PageFile[] {
  const text = code.replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  if (!lines.some((line) => PAGE_FILE_MARK.test(line))) return [{ name: fallbackName, text }];
  const files: { name: string; lines: string[] }[] = [];
  const before: string[] = [];
  for (const line of lines) {
    const m = PAGE_FILE_MARK.exec(line);
    if (m) files.push({ name: m[1]!.trim(), lines: [] });
    else if (files.length) files[files.length - 1]!.lines.push(line);
    else before.push(line);
  }
  // Text above the first marker belongs to the first file (nothing is thrown away).
  if (before.some((line) => line.trim())) files[0]!.lines.unshift(...before);
  return files.map((f) => ({ name: f.name, text: f.lines.join('\n') }));
}

/** Files back into one buffer, each after its marker line; a single file has no marker. */
export function joinPageFiles(files: PageFile[]): string {
  if (files.length === 1) return files[0]!.text;
  return files.map((f) => `${pageFileMark(f.name)}\n${f.text}`).join('\n');
}

/** The page of a step with this code in the editor: the editor's files over the step's own. */
export function pageSource(step: PageStepLike, code: string): PageSource {
  const files = splitPageFiles(code, defaultPageFile(step));
  const edited = (name: string) => files.find((f) => f.name === name)?.text;
  const html = edited(HTML_FILE) ?? step.extra?.[HTML_FILE] ?? '';
  const css = edited(CSS_FILE) ?? step.extra?.[CSS_FILE] ?? null;
  const given = Object.entries(step.extra ?? {})
    .filter(([name]) => name !== HTML_FILE && name !== CSS_FILE && !/\.json$/i.test(name))
    .filter(([name]) => !files.some((f) => f.name === name))
    .map(([name, text]) => ({ name, text }));
  return { html, css, files, ...(given.length ? { given } : {}) };
}

/**
 * The policy every rendered page carries, on top of the frame's sandbox:
 * nothing loads from anywhere (no script, no stylesheet or image by address,
 * no frame, no form target), only the page's own inline styles and `data:`
 * images and fonts.
 */
export const PAGE_CSP =
  "default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'";

/**
 * The frame's sandbox: same origin, so the app can read the rendered
 * document from outside, and nothing else. Without `allow-scripts` no script,
 * event handler attribute or `javascript:` address runs in the page; without
 * `allow-forms`, `allow-popups` and the navigation tokens nothing is sent or opened.
 */
export const PAGE_SANDBOX = 'allow-same-origin';

/**
 * The live preview's sandbox: the same, plus forms, so the browser's own
 * validation messages show when the learner presses a submit button and a
 * `<form method="dialog">` closes its dialog. Nothing is ever sent: the
 * page's policy has `form-action 'none'`, and the preview cancels every
 * submit from outside the frame as well. Still no scripts, popups or navigation.
 */
export const PAGE_PREVIEW_SANDBOX = 'allow-same-origin allow-forms';

/** Marks what the runner adds to the page, so checks don't count it. */
export const PAGE_MARK_ATTR = 'data-offerpath';

/** The widths checks and the preview use: a phone, a tablet, a laptop. */
export const PAGE_WIDTHS = { phone: 375, tablet: 768, desktop: 1280 } as const;
export type PageSize = keyof typeof PAGE_WIDTHS;
export const PAGE_HEIGHT = 800;

const DOCTYPE = /^(?:\s|<!--[\s\S]*?-->)*<!doctype[^>]*>/i;
const STYLES_LINK =
  /<link\b(?=[^>]*\brel\s*=\s*["']?stylesheet\b)(?=[^>]*\bhref\s*=\s*["']?(?:\.\/)?styles\.css["'\s>])[^>]*>/i;

/** CSS as the text of a `<style>` element: an end tag inside it can't close the element. */
const styleText = (css: string) => css.replace(/<\/(style)/gi, '<\\/$1');

export interface PageDocumentOptions {
  /**
   * The preview only: the browser's own dark defaults (`color-scheme: dark`)
   * for a page that sets no colours. Checks always read the page with light defaults.
   */
  scheme?: 'light' | 'dark';
  /**
   * The preview only, where a person can click: links and forms target a new
   * window by default, which the frame's sandbox refuses to open. A second
   * lock behind the preview's own guard (`preview.ts`) and the policy.
   */
  interactive?: boolean;
}

/**
 * The document the browser renders for a page: the step's HTML as written,
 * with the policy as the first thing in it (right after the doctype, so
 * nothing of the learner's comes before the policy and `document.doctype` is
 * what they wrote) and the step's CSS in place of its `<link rel="stylesheet" href="styles.css">`.
 */
export function buildPageDocument(source: PageSource, options: PageDocumentOptions = {}): string {
  const policy =
    `<meta ${PAGE_MARK_ATTR}="policy" http-equiv="Content-Security-Policy" content="${PAGE_CSP}">` +
    (options.scheme === 'dark'
      ? `<meta ${PAGE_MARK_ATTR}="scheme" name="color-scheme" content="dark">`
      : '') +
    (options.interactive ? `<base ${PAGE_MARK_ATTR}="base" target="_blank">` : '');
  let html = source.html.replace(/\r\n/g, '\n');
  let style = '';
  if (source.css !== null) {
    style = `<style data-file="${CSS_FILE}">\n${styleText(source.css)}\n</style>`;
    if (STYLES_LINK.test(html)) {
      html = html.replace(STYLES_LINK, () => style);
      style = '';
    } else {
      const head = /<\/head\s*>/i.exec(html);
      if (head) {
        html = html.slice(0, head.index) + style + html.slice(head.index);
        style = '';
      }
    }
  }
  const doctype = DOCTYPE.exec(html);
  const at = doctype ? doctype[0].length : 0;
  // A page with no </head> gets its CSS right after the policy.
  return html.slice(0, at) + policy + style + html.slice(at);
}
