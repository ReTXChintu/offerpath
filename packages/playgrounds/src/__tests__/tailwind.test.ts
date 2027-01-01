import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { pageSource, type PageSource } from '../dom/files';
import { emulateMedia, forceableSelector } from '../dom/states';
import { classesInCss, classesInHtml, utilitiesCss } from '../tailwind/compile';
import { compileTailwind } from '../tailwind/load';
import { classCandidates, scannedFiles } from '../tailwind/scan';

const page = (html: string, css: string | null = null, more: Partial<PageSource> = {}) =>
  compileTailwind({ html, css, files: [{ name: 'index.html', text: html }], ...more });

/** The classes Tailwind makes CSS for, from a list of candidates. */
async function made(candidates: string[], css = '@import "tailwindcss" source(none);') {
  const list = candidates.join('\n');
  const { css: out } = await compileTailwind({
    html: '',
    css: `${css}\n@source "./list.txt";`,
    files: [],
    given: [{ name: 'list.txt', text: list }],
  });
  return [...classesInCss(utilitiesCss(out))].sort();
}

/**
 * What Tailwind's own scanner finds in each text. It is a native module, so it
 * runs in a process of its own: loaded in one of Vitest's worker threads it
 * can take the whole run down when the thread ends.
 */
function oxide(texts: { content: string; extension: string }[]): string[][] {
  const script = `
    const { Scanner } = require('@tailwindcss/oxide');
    const texts = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    const found = texts.map((t) =>
      new Scanner({}).getCandidatesWithPositions(t).map((c) => c.candidate));
    process.stdout.write(JSON.stringify(found));`;
  const out = execFileSync(process.execPath, ['-e', script], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    input: JSON.stringify(texts),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out) as string[][];
}

describe('finding class names', () => {
  const samples: [string, string, string][] = [
    [
      'html',
      'html',
      `<div class="p-4 md:flex hover:bg-blue-500/50 -mt-2 !m-1 w-1/2 text-sm/6">flex.</div>`,
    ],
    ['single quotes', 'html', `<p class='grid gap-1.5'>x</p><p class=underline>y</p>`],
    [
      'arbitrary values',
      'html',
      `<div class="grid-cols-[1fr_2fr] bg-[url('/a.png')] before:content-['hi'] [mask-type:luminance] [&>p]:mt-4 w-[calc(100%-1rem)] bg-(--brand) data-[state=open]:block supports-[display:grid]:grid top-[-3px]"></div>`,
    ],
    [
      'groups and peers',
      'html',
      `<a class="group/item group-hover/item:underline peer-checked:p-2 group-data-[on=true]:flex *:p-1 @md:flex has-[:checked]:m-2 aria-expanded:p-3 not-hover:p-9 in-[.x]:p-7"></a>`,
    ],
    [
      'JSX',
      'tsx',
      "const a = <b className={`p-4 ${on ? 'flex' : 'hidden'} m-2`} />; const m = { ok: 'bg-green-600', 'text-red-500': bad };",
    ],
    ['clsx', 'tsx', `clsx(['p-4', on && "m-2"], { 'ring-2 ring-red-500': bad })`],
    [
      'pieces of a name',
      'tsx',
      "const c = `bg-${color}-600 text-${size} p-${n}`; const d = 'bg-' + color + '-600'; const e = `${x}flex grid${y} block`;",
    ],
    ['comments and prose', 'tsx', `// the table is hidden, see p-4.\n/* use mt-8 (or mb-8) */`],
    ['Vue and Svelte', 'vue', `<a :class="{ 'p-4': on, flex: !on }" class:underline={x} />`],
  ];

  it.each(samples)('agrees with Tailwind’s own scanner on %s', async (_name, extension, text) => {
    expect(await made(classCandidates(text))).toEqual(
      await made(oxide([{ content: text, extension }])[0]!),
    );
  });

  it('agrees with it on every file of the Tailwind plugin, and on real components', async () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(html|jsx?|tsx)$/.test(name) && name !== 'checks.js') files.push(full);
      }
    };
    const root = fileURLToPath(new URL('../../../../', import.meta.url));
    walk(join(root, 'plugins/tailwind/lessons'));
    walk(join(root, 'plugins/html/lessons/05-forms'));
    walk(join(root, 'packages/learn/src/features/learn'));
    expect(files.length).toBeGreaterThan(20);
    const ours = new Set<string>();
    const theirs = new Set<string>();
    const texts = files.map((file) => ({
      content: readFileSync(file, 'utf8'),
      extension: file.split('.').pop()!,
    }));
    for (const { content } of texts) for (const c of classCandidates(content)) ours.add(c);
    for (const c of oxide(texts).flat()) theirs.add(c);
    expect(await made([...ours])).toEqual(await made([...theirs]));
  });

  it('never finds a name that is put together from pieces', async () => {
    const found = classCandidates("const c = `bg-${color}-600`; const d = 'bg-' + color + '-600';");
    expect(await made(found)).toEqual([]);
  });

  it('scans every file but the style sheets, or only what @source names', () => {
    const files = ['index.html', 'badge.js', 'styles.css', 'notes.md'].map((name) => ({
      name,
      text: '',
    }));
    const names = (
      ...args: [Parameters<typeof scannedFiles>[1], Parameters<typeof scannedFiles>[2]]
    ) => scannedFiles(files, ...args).map((f) => f.name);
    const source = (pattern: string, negated = false) => ({ base: '/', pattern, negated });
    expect(names(null, [])).toEqual(['index.html', 'badge.js', 'notes.md']);
    expect(names('none', [])).toEqual([]);
    expect(names('none', [source('./badge.js')])).toEqual(['badge.js']);
    expect(names('none', [source('../src/**/*.{js,html}')])).toEqual(['index.html', 'badge.js']);
    expect(names(null, [source('./notes.md', true)])).toEqual(['index.html', 'badge.js']);
    expect(names({ base: '/', pattern: '*.js' }, [])).toEqual(['badge.js']);
    // A file can say where it is: a package is only scanned when it is named.
    const panel = { name: 'panel.js', text: '// path: node_modules/@acme/ui/panel.js\n' };
    const scanned = (...sources: Parameters<typeof scannedFiles>[2]) =>
      scannedFiles([panel], null, sources).length;
    expect(scanned()).toBe(0);
    expect(scanned(source('../node_modules/@acme/ui/panel.js'))).toBe(1);
    expect(scanned(source('../node_modules/@acme/ui'))).toBe(1);
    expect(scanned(source('../node_modules/@acme/charts'))).toBe(0);
    expect(scanned(source('./panel.js'))).toBe(0);
  });
});

describe('compiling a page', () => {
  it('makes the CSS for the classes in the page, with the one-line style sheet by default', async () => {
    const { css, unknown, error } = await page('<p class="p-4 md:flex text-gren-500 group">x</p>');
    expect(error).toBeUndefined();
    expect(utilitiesCss(css)).toContain('.p-4 {\n  padding: calc(var(--spacing) * 4);\n}');
    expect(css).toContain('@layer base');
    // Tailwind is silent about a typo; the lab says it.
    expect(unknown).toEqual(['text-gren-500']);
  });

  it('reads the theme, custom utilities and variants of styles.css', async () => {
    const css =
      '@import "tailwindcss";\n@theme { --color-brand: #0af; --breakpoint-tab: 30rem; }\n@utility stack { display: grid; }\n@custom-variant dark (&:where(.dark, .dark *));';
    const { css: out, unknown } = await page(
      '<p class="bg-brand tab:p-2 stack dark:p-1 dark">x</p>',
      css,
    );
    expect(unknown).toEqual([]);
    expect(out).toContain('--color-brand: #0af');
    expect(out).toContain('width >= 30rem');
    expect(out).toContain(':where(.dark, .dark *)');
  });

  it('answers a mistake in the CSS with the compiler’s words, and runs no JavaScript', async () => {
    const wrong = async (css: string) => (await page('<p class="p-4">x</p>', css)).error;
    expect(await wrong('@import "tailwindcss";\n.a { @apply p-four; }')).toMatch(/p-four/);
    expect(await wrong('@import "tailwindcss";\n.a { color: red;')).toMatch(/closing/i);
    expect(await wrong('@import "tailwindcss";\n@plugin "./evil.js";')).toMatch(
      /does not run JavaScript plugins/,
    );
    expect(await wrong('@import "tailwindcss";\n@config "./tailwind.config.js";')).toMatch(
      /config files/,
    );
    expect(
      await wrong('@import "http://evil.test/a.css";\n@import "tailwindcss";'),
    ).toBeUndefined();
    expect(await wrong('@import "./other.css";')).toMatch(/no style sheet/);
  });

  it('only sees the files @source names', async () => {
    const step = {
      lang: 'javascript',
      extra: {
        'index.html': '<p class="bg-red-500 p-4">x</p>',
        'styles.css': '@import "tailwindcss" source(none);\n@source "./component.js";',
        'preview.json': '{}',
      },
    };
    const source = pageSource(step, "export const c = 'bg-red-500';");
    expect(source.files.map((f) => f.name)).toEqual(['component.js']);
    expect(source.given).toBeUndefined();
    const { css, unknown } = await compileTailwind(source);
    expect(css).toContain('.bg-red-500');
    expect(unknown).toEqual(['p-4']);
  });

  it('reads class attributes and escaped names', () => {
    expect(
      classesInHtml(
        `<a class="p-4 [&amp;&gt;p]:m-2"><b CLASS='x'></b><c class=y></c><!-- <i class="no"> -->`,
      ),
    ).toEqual(['p-4', '[&>p]:m-2', 'x', 'y']);
    expect([...classesInCss('.\\32 xl\\:p-1\\.5 { } .a.b:hover {}')]).toEqual([
      '2xl:p-1.5',
      'a',
      'b',
    ]);
  });
});

describe('forced states and system settings', () => {
  it('makes a selector answer to a forced state, and leaves escaped names alone', () => {
    const has = (s: string) => `:is(:${s}, [data-offerpath-state~="${s}"])`;
    expect(forceableSelector('.hover\\:p-4:hover')).toBe(`.hover\\:p-4${has('hover')}`);
    expect(forceableSelector('.a:focus-visible::before')).toBe(`.a${has('focus-visible')}::before`);
    expect(forceableSelector('.a:first-child')).toBe('.a:first-child');
  });

  it('answers media queries about the system, and no others', () => {
    const yes = '(min-width: 0px)';
    const no = '((max-width: 0px) and (min-width: 1px))';
    expect(emulateMedia('(prefers-color-scheme: dark)', {})).toBe(no);
    expect(emulateMedia('(prefers-color-scheme: dark)', { scheme: 'dark' })).toBe(yes);
    expect(emulateMedia('not (prefers-reduced-motion: reduce)', {})).toBe(`not ${no}`);
    expect(emulateMedia('(hover: hover) and (min-width: 40rem)', {})).toBe(
      `${yes} and (min-width: 40rem)`,
    );
    expect(emulateMedia('(hover)', { pointer: 'touch' })).toBe(no);
    expect(emulateMedia('(width >= 48rem)', {})).toBe('(width >= 48rem)');
    // The preview only answers for its own dark mode switch.
    const only = ['prefers-color-scheme'];
    expect(emulateMedia('(prefers-color-scheme: dark)', { scheme: 'dark' }, only)).toBe(yes);
    expect(emulateMedia('(hover: hover)', { scheme: 'dark' }, only)).toBe('(hover: hover)');
  });
});
