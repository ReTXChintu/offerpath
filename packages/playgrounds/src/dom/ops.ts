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
] as const;
export type PageOp = (typeof PAGE_OPS)[number];

/**
 * The page a run reads: the app's hidden frames (`PageReader`), or the same
 * reader inside a browser driven from Node (`plugins:verify`, the tests).
 */
export interface PageHost {
  /** Starts a run on this page; frames are made when a check first asks for a width. */
  open(source: PageSource): Promise<void>;
  call(op: string, args: unknown[]): Promise<unknown>;
  /** Ends the run and removes its frames. */
  close(): Promise<void>;
}
