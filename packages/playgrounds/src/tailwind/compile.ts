/**
 * Tailwind CSS in the app, offline (docs/learn.md, "The Tailwind compiler"):
 * a step's HTML and `styles.css` in, the CSS a browser can read out. It is
 * Tailwind's own compiler (the `tailwindcss` package, version 4), which is
 * plain JavaScript without `eval`; only the search for class names is ours
 * (`scan.ts`). In the app it runs in its own worker (`runners/tailwind.ts`),
 * in `plugins:verify` and the tests in the Node process. It never runs
 * the learner's code: `@plugin` and `@config` files are refused.
 */
import { CSS_FILE, HTML_FILE, type PageFile, type PageSource } from '../dom/files';

import { classCandidates, scannedFiles, type SourcePattern, type SourceRoot } from './scan';

/** The part of the `tailwindcss` module this uses. */
export interface TailwindModule {
  compile(
    css: string,
    options: {
      base: string;
      loadStylesheet(
        id: string,
        base: string,
      ): Promise<{ path: string; base: string; content: string }>;
      loadModule(id: string, base: string, hint: 'plugin' | 'config'): Promise<never>;
    },
  ): Promise<{
    sources: SourcePattern[];
    root: SourceRoot;
    build(candidates: string[]): string;
  }>;
}

/** Tailwind's own style sheets, by the names an `@import` gives them. */
export interface TailwindSheets {
  index: string;
  theme: string;
  preflight: string;
  utilities: string;
}

export interface TailwindResult {
  /** The CSS for the page; '' when it did not compile. */
  css: string;
  /** Why it did not compile, in the compiler's words. */
  error?: string;
  /** Classes the page uses that have no CSS: a typo, or a name the scanner never saw. */
  unknown: string[];
}

export type TailwindCompiler = (source: PageSource) => Promise<TailwindResult>;

/** What a step without a `styles.css` gets: the one line a new project has. */
export const DEFAULT_TAILWIND_CSS = '@import "tailwindcss";\n';

/** Classes that mark an element for others (`group-hover:`, `peer-checked:`) and have no CSS of their own. */
const MARKERS = /^(?:group|peer)(?:\/[\w-]+)?$|^(?:dark|light|not-prose)$/;

/** The class names in the page's `class` attributes, in order, each once. */
export function classesInHtml(html: string): string[] {
  const out = new Set<string>();
  const text = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const m of text.matchAll(/\sclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi)) {
    const value = (m[1] ?? m[2] ?? m[3] ?? '')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<')
      .replace(/&amp;/g, '&');
    for (const name of value.split(/\s+/)) if (name) out.add(name);
  }
  return [...out];
}

/** The class names a style sheet has rules for, with CSS escapes undone (`.md\:flex` → `md:flex`). */
export function classesInCss(css: string): Set<string> {
  const out = new Set<string>();
  for (const m of css.matchAll(/\.((?:\\[0-9a-f]{1,6}\s?|\\[^\n]|[\w-]|[\u0080-\uffff])+)/gi)) {
    out.add(
      m[1]!.replace(/\\(?:([0-9a-f]{1,6})\s?|([^\n]))/gi, (_all, hex?: string, char?: string) =>
        hex ? String.fromCodePoint(parseInt(hex, 16) || 0xfffd) : char!,
      ),
    );
  }
  return out;
}

/** The utilities in compiled CSS, without the theme, the reset and the `@property` lines around them. */
export function utilitiesCss(css: string): string {
  const open = '@layer utilities {\n';
  const at = css.startsWith(open) ? 0 : css.indexOf(`\n${open}`) + 1;
  if (!css.startsWith(open, at)) return '';
  const from = at + open.length;
  const end = css.indexOf('\n}', from - 1);
  return css
    .slice(from, end < 0 ? undefined : end)
    .split('\n')
    .map((line) => line.replace(/^ {2}/, ''))
    .join('\n')
    .trim();
}

export function createTailwindCompiler(
  tailwind: TailwindModule,
  sheets: TailwindSheets,
): TailwindCompiler {
  const own: Record<string, string> = {
    tailwindcss: sheets.index,
    'tailwindcss/index.css': sheets.index,
    'tailwindcss/index': sheets.index,
    'tailwindcss/theme.css': sheets.theme,
    'tailwindcss/theme': sheets.theme,
    'tailwindcss/preflight.css': sheets.preflight,
    'tailwindcss/preflight': sheets.preflight,
    'tailwindcss/utilities.css': sheets.utilities,
    'tailwindcss/utilities': sheets.utilities,
  };
  return async (source) => {
    const files: PageFile[] = [...source.files, ...(source.given ?? [])];
    const has = (name: string) => files.some((f) => f.name === name);
    if (!has(HTML_FILE)) files.push({ name: HTML_FILE, text: source.html });
    try {
      const compiler = await tailwind.compile(source.css ?? DEFAULT_TAILWIND_CSS, {
        base: '/',
        async loadStylesheet(id, base) {
          const content =
            own[id] ??
            files.find((f) => f.name === id.replace(/^\.\//, '') && f.name !== CSS_FILE)?.text;
          if (content === undefined) {
            throw new Error(
              `There is no style sheet "${id}" here. This lab has "tailwindcss" and the files of the step.`,
            );
          }
          return { path: `/${id}`, base, content };
        },
        async loadModule(id, _base, hint) {
          throw new Error(
            `This lab does not run JavaScript ${hint === 'config' ? 'config files' : 'plugins'} ("${id}"). Write it in CSS: @theme, @utility and @custom-variant.`,
          );
        },
      });
      const candidates = new Set<string>();
      for (const file of scannedFiles(files, compiler.root, compiler.sources)) {
        for (const name of classCandidates(file.text)) candidates.add(name);
      }
      const css = compiler.build([...candidates]);
      const styled = classesInCss(css);
      // A `<style>` in the page styles its own classes.
      for (const m of source.html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style/gi)) {
        for (const name of classesInCss(m[1]!)) styled.add(name);
      }
      const unknown = classesInHtml(source.html).filter(
        (name) => !styled.has(name) && !MARKERS.test(name),
      );
      return { css, unknown };
    } catch (e) {
      return { css: '', error: e instanceof Error ? e.message : String(e), unknown: [] };
    }
  };
}
