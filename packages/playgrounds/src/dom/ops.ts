import type { PageSource } from './files';

/**
 * What a `dom` step's check script can ask about the rendered page. Each is
 * an async function on `ctx` inside QuickJS (`await ctx.style('.card', 'display', { width: 375 })`);
 * the answer is read from the real document by the page reader (`reader.ts`).
 * See docs/learn.md, "Pages in a real browser engine".
 */
export const PAGE_OPS = [
  // Elements
  'count',
  'el',
  'all',
  'text',
  'texts',
  'attr',
  'attrs',
  // Rendering
  'style',
  'styles',
  'box',
  'boxes',
  'topAt',
  'scrollTo',
  // Accessibility
  'name',
  'role',
  'outline',
  'landmarks',
  'tabOrder',
  'contrast',
  // The document and its style sheets
  'doc',
  'rules',
  'keyframes',
  'layers',
  // Changing the page before reading it
  'setAttr',
  'validity',
  'force',
  'emulate',
] as const;
export type PageOp = (typeof PAGE_OPS)[number];

/** What compiling a page's CSS found out (Tailwind). */
export interface OpenedPage {
  /** The CSS did not compile: no page was opened, and the run is one red line. */
  error?: string;
  /** Classes of the page that have no CSS. */
  unknown: string[];
  /** The CSS the page was rendered with. */
  css: string;
}

/**
 * The page a run reads: the app's hidden frames (`PageReader`), or the same
 * reader inside a browser driven from Node (`plugins:verify`, the tests).
 */
export interface PageHost {
  /**
   * Starts a run on this page; frames are made when a check first asks for a
   * width. A host that compiles the CSS first (`withTailwind`) answers with
   * how that went.
   */
  open(source: PageSource): Promise<OpenedPage | void>;
  call(op: string, args: unknown[]): Promise<unknown>;
  /** Ends the run and removes its frames. */
  close(): Promise<void>;
}
