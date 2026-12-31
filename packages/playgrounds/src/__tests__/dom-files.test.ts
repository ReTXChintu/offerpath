import { describe, expect, it } from 'vitest';

import { blend, contrastRatio, isLargeText, parseColor, showColor } from '../dom/color';
import {
  buildPageDocument,
  defaultPageFile,
  joinPageFiles,
  PAGE_CSP,
  pageFileLang,
  pageSource,
  splitPageFiles,
} from '../dom/files';

const HTML =
  '<!doctype html>\n<html lang="en">\n<head>\n<title>T</title>\n</head>\n<body></body>\n</html>\n';

describe('page files', () => {
  it('reads a buffer without markers as the one file of the step', () => {
    expect(splitPageFiles('<p>Hi</p>', 'index.html')).toEqual([
      { name: 'index.html', text: '<p>Hi</p>' },
    ]);
    expect(defaultPageFile({ lang: 'css' })).toBe('styles.css');
    expect(defaultPageFile({ lang: 'html' })).toBe('index.html');
    // No language: the buffer is the file the step does not ship.
    expect(defaultPageFile({ extra: { 'index.html': HTML } })).toBe('styles.css');
    expect(defaultPageFile({})).toBe('index.html');
  });

  it('splits a buffer with markers, in HTML, CSS or // comments, and joins it back', () => {
    const buffer = [
      '<!-- ==== file: index.html ==== -->',
      '<main>Hi</main>',
      '',
      '/* ==== file: styles.css ==== */',
      'main { color: red; }',
      '',
    ].join('\n');
    const files = splitPageFiles(buffer);
    expect(files).toEqual([
      { name: 'index.html', text: '<main>Hi</main>\n' },
      { name: 'styles.css', text: 'main { color: red; }\n' },
    ]);
    expect(splitPageFiles(joinPageFiles(files))).toEqual(files);
    expect(splitPageFiles('// ==== file: styles.css ====\na { b: c }')[0]).toEqual({
      name: 'styles.css',
      text: 'a { b: c }',
    });
    // Whatever is typed in one file comes back exactly: blank lines at its end too.
    for (const typed of ['', 'x', 'x\n', 'x\n\n\n', '\n\nx']) {
      const edited = [
        { name: 'index.html', text: typed },
        { name: 'styles.css', text: 'p {}\n' },
      ];
      expect(splitPageFiles(joinPageFiles(edited))).toEqual(edited);
    }
    expect(pageFileLang('styles.css')).toBe('css');
    expect(pageFileLang('index.html')).toBe('html');
  });

  it('keeps text above the first marker, in the first file', () => {
    const files = splitPageFiles('<h1>Top</h1>\n<!-- ==== file: index.html ==== -->\n<p>x</p>');
    expect(files[0]!.text).toBe('<h1>Top</h1>\n<p>x</p>');
  });

  it("takes the editor's files over the step's own", () => {
    const step = { lang: 'css', extra: { 'index.html': HTML, 'styles.css': 'old {}' } };
    expect(pageSource(step, 'new {}')).toMatchObject({ html: HTML, css: 'new {}' });
    expect(pageSource({ lang: 'html' }, '<p>x</p>')).toMatchObject({ html: '<p>x</p>', css: null });
    expect(pageSource({ lang: 'html', extra: { 'styles.css': 'p {}' } }, '<p>x</p>').css).toBe(
      'p {}',
    );
  });
});

describe('buildPageDocument', () => {
  it('puts the policy first, right after the doctype', () => {
    const doc = buildPageDocument({ html: HTML, css: null, files: [] });
    expect(
      doc.startsWith(
        '<!doctype html><meta data-offerpath="policy" http-equiv="Content-Security-Policy"',
      ),
    ).toBe(true);
    expect(doc).toContain(`content="${PAGE_CSP}"`);
    // Nothing of the page comes before the policy.
    expect(doc.indexOf('<html lang="en">')).toBeGreaterThan(doc.indexOf(PAGE_CSP));
  });

  it('keeps a page without a doctype without one (a check can tell it is missing)', () => {
    const doc = buildPageDocument({ html: '<p>Hi</p>', css: null, files: [] });
    expect(doc.startsWith('<meta data-offerpath="policy"')).toBe(true);
    expect(doc.toLowerCase()).not.toContain('<!doctype');
  });

  it('skips comments and white space before the doctype', () => {
    const doc = buildPageDocument({
      html: '\n<!-- a page -->\n<!DOCTYPE html><p>x',
      css: null,
      files: [],
    });
    expect(doc.startsWith('\n<!-- a page -->\n<!DOCTYPE html><meta data-offerpath="policy"')).toBe(
      true,
    );
  });

  it('puts the CSS in place of the link to styles.css, else at the end of the head', () => {
    const linked = HTML.replace(
      '<title>T</title>',
      '<title>T</title>\n<link rel="stylesheet" href="styles.css">',
    );
    const a = buildPageDocument({ html: linked, css: 'p { color: red; }', files: [] });
    expect(a).not.toContain('<link');
    expect(a).toContain('<style data-file="styles.css">\np { color: red; }\n</style>');
    const b = buildPageDocument({ html: HTML, css: 'p { color: red; }', files: [] });
    expect(b).toContain('</style></head>');
    // No head at all: the CSS follows the policy.
    const c = buildPageDocument({ html: '<p>x</p>', css: 'p {}', files: [] });
    expect(c).toMatch(/^<meta [^>]+><style data-file="styles.css">/);
  });

  it('does not let CSS close its own style element', () => {
    const doc = buildPageDocument({
      html: HTML,
      css: 'p::after { content: "</style><script>alert(1)</script>"; }',
      files: [],
    });
    expect(doc).not.toContain('</style><script>');
    expect(doc).toContain('<\\/style>');
  });

  it('adds the dark colour scheme only when asked (the preview)', () => {
    expect(buildPageDocument({ html: HTML, css: null, files: [] })).not.toContain('color-scheme');
    expect(buildPageDocument({ html: HTML, css: null, files: [] }, { scheme: 'dark' })).toContain(
      '<meta data-offerpath="scheme" name="color-scheme" content="dark">',
    );
  });
});

describe('colour maths', () => {
  it('parses the forms computed colours take', () => {
    expect(parseColor('rgb(255, 0, 0)')).toEqual({ r: 255, g: 0, b: 0, a: 1 });
    expect(parseColor('rgba(0, 0, 0, 0.5)')).toEqual({ r: 0, g: 0, b: 0, a: 0.5 });
    expect(parseColor('rgb(10 20 30 / 50%)')).toEqual({ r: 10, g: 20, b: 30, a: 0.5 });
    expect(parseColor('color(srgb 1 0.5 0 / 0.25)')).toEqual({ r: 255, g: 127.5, b: 0, a: 0.25 });
    expect(parseColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });
    expect(parseColor('oklch(0.7 0.1 200)')).toBeNull();
  });

  it('computes WCAG contrast', () => {
    const white = parseColor('rgb(255, 255, 255)')!;
    const black = parseColor('rgb(0, 0, 0)')!;
    expect(contrastRatio(white, black)).toBeCloseTo(21, 5);
    // #767676 on white is the lightest grey that passes AA.
    expect(contrastRatio(parseColor('rgb(118, 118, 118)')!, white)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(parseColor('rgb(119, 119, 119)')!, white)).toBeLessThan(4.5);
  });

  it('blends a see-through colour over what is behind it', () => {
    const half = blend({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255, a: 1 });
    expect(showColor(half)).toBe('rgb(128, 128, 128)');
    expect(showColor({ r: 1, g: 2, b: 3, a: 0.5 })).toBe('rgba(1, 2, 3, 0.5)');
  });

  it('knows large text', () => {
    expect(isLargeText(24, 400)).toBe(true);
    expect(isLargeText(19, 700)).toBe(true);
    expect(isLargeText(19, 400)).toBe(false);
  });
});
