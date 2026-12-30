import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildPageDocument, PAGE_PREVIEW_SANDBOX, pageSource } from '../dom/files';
import type { ElementInfo, RuleInfo } from '../dom/reader';
import { loadPlugin } from '../loader';
import { createNodeChecker } from '../node';

import {
  buildReaderScript,
  chromiumInstalled,
  openBrowserHost,
  type BrowserHost,
} from './browser-host';

/**
 * The `dom` runner against a real browser engine (Playwright's Chromium): the
 * same page reader the app uses, in a page served with the desktop's Content
 * Security Policy. CI installs Chromium first; without it these are skipped
 * on a developer's computer, never in CI.
 */
const run = chromiumInstalled() || !!process.env.CI;
if (!run) {
  console.warn(
    "Skipping the page runner tests: Playwright's Chromium is not installed (pnpm --filter @offerpath/web exec playwright install chromium).",
  );
}

const page = (body: string, head = '') =>
  `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Test page</title>\n${head}\n</head>\n<body>\n${body}\n</body>\n</html>\n`;

describe.skipIf(!run)('the page reader in Chromium', () => {
  let b: BrowserHost;
  let script: string;
  const open = (html: string, css: string | null = null) => b.host.open({ html, css, files: [] });
  const call = <T>(op: string, ...args: unknown[]) => b.host.call(op, args) as Promise<T>;

  beforeAll(async () => {
    script = await buildReaderScript();
    b = await openBrowserHost(script);
  });
  afterAll(async () => {
    await b?.close();
  });

  describe('safety', () => {
    const hostile = page(
      `<div id="box" onclick="parent.pwned = 'click'">hi</div>
       <img src="http://evil.test/img.png" onerror="parent.pwned = 'onerror'" alt="a">
       <a id="js" href="javascript:parent.pwned = 'js-url'">js</a>
       <a id="out" href="http://evil.test/link" ping="http://evil.test/ping">out</a>
       <form action="http://evil.test/form"><input name="q"><button>go</button></form>
       <iframe src="http://evil.test/frame"></iframe>
       <object data="http://evil.test/object"></object>
       <video src="http://evil.test/video.mp4" autoplay></video>
       <script>parent.pwned = 'inline script'; fetch('http://evil.test/fetch');</script>
       <script src="http://evil.test/ext.js"></script>`,
      `<meta http-equiv="refresh" content="0;url=http://evil.test/refresh">
       <base href="http://evil.test/">
       <link rel="stylesheet" href="http://evil.test/sheet.css">
       <link rel="preload" as="image" href="http://evil.test/preload.png">
       <style>@import url(http://evil.test/import.css); #box { background: url(http://evil.test/bg.png); width: 200px; }
       @font-face { font-family: x; src: url(http://evil.test/font.woff2); } body { font-family: x; }</style>
       <script>parent.pwned = 'head script'; parent.token = parent.localStorage.getItem('token');</script>`,
    );

    const probe = async (host: BrowserHost) => {
      await host.page.evaluate(() => localStorage.setItem('token', 'SECRET'));
      await host.host.open({ html: hostile, css: null, files: [] });
      const width = await host.host.call('style', ['#box', 'width']);
      // The policy stays in force after its meta element is taken out of the document:
      // a style that asks for an image later still loads nothing.
      expect(await host.host.call('count', ['meta[http-equiv]'])).toBe(1);
      await host.host.call('setAttr', [
        '#box',
        'style',
        'background: url(http://evil.test/later.png)',
      ]);
      await host.host.call('topAt', ['#box']);
      await host.page.waitForTimeout(400);
      const leaked = await host.page.evaluate(() => {
        const w = window as unknown as { pwned?: string; token?: string };
        return { pwned: w.pwned ?? null, token: w.token ?? null };
      });
      await host.host.close();
      return { width, leaked, requests: [...host.host.requests] };
    };

    it('runs no script of the page and loads nothing, under the desktop policy', async () => {
      const r = await probe(b);
      expect(r.width).toBe('200px');
      expect(r.leaked).toEqual({ pwned: null, token: null });
      expect(r.requests).toEqual([]);
    });

    it('does the same in an app without a policy of its own (the web app)', async () => {
      const plain = await openBrowserHost(script, null);
      try {
        const r = await probe(plain);
        expect(r.width).toBe('200px');
        expect(r.leaked).toEqual({ pwned: null, token: null });
        expect(r.requests).toEqual([]);
      } finally {
        await plain.close();
      }
    });

    it('leaves no frame behind after a run', async () => {
      await open(page('<p>x</p>'));
      await call('count', 'p', { width: 375 });
      await call('count', 'p', { width: 1280 });
      expect(await b.page.evaluate(() => document.querySelectorAll('iframe').length)).toBe(2);
      expect(
        await b.page.evaluate(() =>
          Array.from(document.querySelectorAll('iframe')).map((f) => f.getAttribute('sandbox')),
        ),
      ).toEqual(['allow-same-origin', 'allow-same-origin']);
      await b.host.close();
      expect(await b.page.evaluate(() => document.querySelectorAll('iframe').length)).toBe(0);
    });

    it("still reads a page whose elements shadow the DOM's own names", async () => {
      await open(
        page(
          `<img name="querySelectorAll" alt="x"><img name="documentElement" alt="y">
           <form id="f" name="title"><input name="getAttribute"><input name="textContent"></form>`,
        ),
      );
      expect(await call('count', 'img')).toBe(2);
      expect(await call('attr', '#f', 'name')).toBe('title');
      expect((await call<{ title: string }>('doc')).title).toBe('Test page');
    });
  });

  describe('rendering', () => {
    const CSS = `
      body { margin: 0; }
      .cards { display: flex; flex-direction: column; gap: 16px; }
      .card { padding: 16px; border: 1px solid #ccc; box-sizing: border-box; }
      .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
      @media (min-width: 768px) { .cards { flex-direction: row; } .card { flex: 1; } }
    `;
    const HTML = page(
      `<div class="cards"><div class="card">A</div><div class="card">B</div><div class="card">C</div></div>
       <div class="grid"><div>1</div><div>2</div><div>3</div><div>4</div></div>`,
      '<link rel="stylesheet" href="styles.css">',
    );

    it('answers by what the page does at each width, not by the text of the CSS', async () => {
      await open(HTML, CSS);
      expect(await call('style', '.cards', 'flex-direction', { width: 375 })).toBe('column');
      expect(await call('style', '.cards', 'flexDirection', { width: 1280 })).toBe('row');
      const phone = await call<{ left: number; top: number; width: number }[]>('boxes', '.card', {
        width: 375,
      });
      expect(phone.map((c) => c.width)).toEqual([375, 375, 375]);
      expect(new Set(phone.map((c) => c.left)).size).toBe(1);
      const wide = await call<{ left: number; top: number; width: number }[]>('boxes', '.card', {
        width: 1280,
      });
      expect(new Set(wide.map((c) => c.top)).size).toBe(1);
      expect(new Set(wide.map((c) => c.left)).size).toBe(3);
      // auto-fit: one column on a phone, four on a laptop.
      const cols = async (width: number) =>
        new Set(
          (await call<{ left: number }[]>('boxes', '.grid > div', { width })).map((x) => x.left),
        ).size;
      expect(await cols(375)).toBe(1);
      expect(await cols(1280)).toBe(4);
      expect(await call('style', '.card', ['display', 'box-sizing'])).toEqual({
        display: 'block',
        'box-sizing': 'border-box',
      });
    });

    it("gives viewport units the frame's real size on the very first question", async () => {
      // A new frame is sized by the app's next layout; a computed style alone does not wait for it.
      for (const width of [320, 400, 900, 1281, 1700, 2400]) {
        await open(
          page(
            '<p class="fluid">x</p>',
            '<style>.fluid { font-size: clamp(1.5rem, 1rem + 2.5vw, 3rem); }</style>',
          ),
        );
        const expected = Math.min(48, Math.max(24, 16 + width * 0.025));
        const got = parseFloat(await call<string>('style', '.fluid', 'font-size', { width }));
        expect(got, `at ${width} px`).toBeCloseTo(expected, 1);
      }
    });

    it('describes elements, and says null for one that is not there', async () => {
      await open(HTML, CSS);
      const card = await call<ElementInfo>('el', '.card');
      expect(card).toMatchObject({ tag: 'div', classes: ['card'], text: 'A', parent: 'div' });
      expect(await call('el', '.nope')).toBeNull();
      expect(await call('box', '.nope')).toBeNull();
      expect(await call('texts', '.card')).toEqual(['A', 'B', 'C']);
      await expect(call('count', 'div[')).rejects.toThrow(/not a selector/);
    });

    it('reads the document: doctype, language, head, sideways scrolling', async () => {
      await open(page('<div style="width: 600px">wide</div>'));
      const doc = await call<Record<string, unknown>>('doc', { width: 375 });
      expect(doc).toMatchObject({
        doctype: 'html',
        lang: 'en',
        title: 'Test page',
        head: ['meta', 'title'],
        width: 375,
      });
      expect(doc.scrollWidth as number).toBeGreaterThan(375);
      // What the runner adds is not counted.
      expect(await call('count', 'meta')).toBe(1);
      await open('<html><body><p>No doctype</p></body></html>');
      expect(await call('doc')).toMatchObject({ doctype: null, lang: '' });
    });

    it('finds what is on top (stacking contexts) and follows a scroll (sticky)', async () => {
      await open(
        page(
          `<header id="bar">Bar</header>
           <div id="wrap"><div id="menu">Menu</div></div>
           <div id="cover">Cover</div>
           <div style="height: 3000px"></div>`,
          `<style>
            body { margin: 0; }
            #bar { position: sticky; top: 0; height: 50px; background: #333; }
            #wrap { position: relative; z-index: 1; }
            #menu { position: absolute; z-index: 9999; top: 0; left: 0; width: 100px; height: 100px; background: red; }
            #cover { position: absolute; z-index: 2; top: 50px; left: 0; width: 100px; height: 100px; background: blue; }
           </style>`,
        ),
      );
      // z-index 9999 loses: its stacking context (#wrap, z-index 1) is under #cover's.
      expect(await call('topAt', '#menu')).toMatchObject({ id: 'cover', self: false });
      expect(await call('topAt', '#cover')).toMatchObject({ id: 'cover', self: true });
      expect(await call('scrollTo', 800)).toBe(800);
      expect((await call<{ top: number }>('box', '#bar')).top).toBe(0);
    });
  });

  describe('accessibility', () => {
    it('computes names and where they come from', async () => {
      await open(
        page(
          `<label for="a">Email</label><input id="a" type="email">
           <label>Name <input id="b"></label>
           <input id="c" aria-label="Search jobs">
           <span id="t">Phone</span><input id="d" aria-labelledby="t">
           <input id="e" placeholder="City">
           <input id="f">
           <button id="g">Save</button>
           <button id="h"><img src="x.png" alt="Close"></button>
           <button id="i"><svg width="10" height="10"></svg></button>
           <img id="j" src="x.png" alt="A team photo">
           <a id="k" href="/jobs">Open jobs</a>
           <fieldset id="l"><legend>Contact</legend></fieldset>
           <table id="m"><caption>Salaries</caption><tr><th scope="col">Role</th><th scope="row">Dev</th><td>1</td></tr></table>`,
        ),
      );
      const names = async (ids: string) =>
        Promise.all(
          ids.split('').map(async (id) => {
            const el = await call<ElementInfo>('el', `#${id}`);
            return `${el.name}|${el.nameFrom ?? '-'}`;
          }),
        );
      expect(await names('abcdefghijklm')).toEqual([
        'Email|label',
        'Name|label',
        'Search jobs|aria-label',
        'Phone|aria-labelledby',
        'City|placeholder',
        '|-',
        'Save|content',
        'Close|content',
        '|-',
        'A team photo|alt',
        'Open jobs|content',
        'Contact|legend',
        'Salaries|caption',
      ]);
      expect(await call('name', '#a')).toBe('Email');
      expect(await call('role', '#a')).toBe('textbox');
      expect(await call('role', 'th[scope=row]')).toBe('rowheader');
      expect(await call('role', 'th[scope=col]')).toBe('columnheader');
    });

    it('lists landmarks and the heading outline as a screen reader does', async () => {
      await open(
        page(
          `<header><nav aria-label="Main">…</nav></header>
           <main>
             <h1>Jobs</h1>
             <article><header>Not a banner</header><h2>Frontend</h2><h4>Skipped a level</h4></article>
             <section aria-labelledby="s"><h2 id="s">Saved</h2></section>
             <section><h2 hidden>Hidden</h2><div role="heading" aria-level="3">Custom</div></section>
           </main>
           <aside>Tips</aside>
           <footer>© Offerpath</footer>`,
        ),
      );
      expect(await call('landmarks')).toEqual([
        { role: 'banner', tag: 'header', name: '' },
        { role: 'navigation', tag: 'nav', name: 'Main' },
        { role: 'main', tag: 'main', name: '' },
        { role: 'region', tag: 'section', name: 'Saved' },
        { role: 'complementary', tag: 'aside', name: '' },
        { role: 'contentinfo', tag: 'footer', name: '' },
      ]);
      expect(await call('outline')).toEqual([
        { level: 1, text: 'Jobs', tag: 'h1' },
        { level: 2, text: 'Frontend', tag: 'h2' },
        { level: 4, text: 'Skipped a level', tag: 'h4' },
        { level: 2, text: 'Saved', tag: 'h2' },
        { level: 3, text: 'Custom', tag: 'div' },
      ]);
    });

    it('gives the order the Tab key visits', async () => {
      await open(
        page(
          `<a id="a" href="#x">Link</a>
           <div id="fake" onclick="go()">Fake button</div>
           <div id="b" role="button" tabindex="0">Real enough</div>
           <button id="c" disabled>Off</button>
           <button id="d" tabindex="-1">Skipped</button>
           <input id="e" tabindex="2">
           <input id="f" tabindex="1">
           <input id="g" type="hidden">
           <button id="h" style="display: none">Gone</button>
           <details><summary id="i">More</summary><button id="j">Inside closed details</button></details>
           <button id="k">Last</button>`,
        ),
      );
      const order = await call<ElementInfo[]>('tabOrder');
      expect(order.map((el) => el.id)).toEqual(['f', 'e', 'a', 'b', 'i', 'k']);
      expect(await call('el', '#fake')).toMatchObject({ focusable: false, tabbable: false });
      expect(await call('el', '#d')).toMatchObject({ focusable: true, tabbable: false });
    });

    it('measures the contrast of computed colours, blended over what is behind', async () => {
      await open(
        page(
          `<p id="a" style="color: #999">Grey on white</p>
           <p id="b" style="color: #595959">Dark grey on white</p>
           <div style="background: #000"><p id="c" style="color: rgba(255, 255, 255, 0.5)">Half white on black</p></div>
           <h1 id="d" style="color: #888; font-size: 32px">Large text</h1>
           <p id="e" style="color: oklch(0.2 0 0); background: linear-gradient(#fff, #eee)">Modern colour</p>`,
        ),
      );
      expect(await call('contrast', '#a')).toMatchObject({ ratio: 2.85, aa: false, large: false });
      expect(await call('contrast', '#b')).toMatchObject({
        aa: true,
        background: 'rgb(255, 255, 255)',
      });
      expect(await call('contrast', '#c')).toMatchObject({
        color: 'rgb(128, 128, 128)',
        background: 'rgb(0, 0, 0)',
        aa: true,
      });
      expect(await call('contrast', '#d')).toMatchObject({ large: true, aa: true, aaa: false });
      const e = await call<{ ratio: number; image: boolean }>('contrast', '#e');
      expect(e.image).toBe(true);
      expect(e.ratio).toBeGreaterThan(15);
    });
  });

  describe('style sheets and state', () => {
    const CSS = `
      @layer reset, base, components;
      @layer base { a { color: blue; } }
      @layer components { .btn { color: white !important; margin: 0 auto; } }
      :root { --bg: white; }
      [data-theme='dark'] { --bg: black; }
      body { background: var(--bg); }
      .card { transition: transform 0.2s; &:hover { transform: scale(1.05); } }
      @media (prefers-reduced-motion: reduce) { .card { transition: none; } }
      @media (min-width: 600px) { @supports (display: grid) { .page { display: grid; } } }
      @container sidebar (min-width: 300px) { .title { font-size: 2rem; } }
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    `;
    it('reads rules with the at-rules around them', async () => {
      await open(page('<div class="card">x</div>', '<style>p { margin: 0; }</style>'), CSS);
      const rules = await call<RuleInfo[]>('rules');
      const find = (selector: string, where: Partial<RuleInfo> = {}) =>
        rules.find(
          (r) =>
            r.selector === selector &&
            Object.entries(where).every(
              ([k, v]) => JSON.stringify(r[k as keyof RuleInfo]) === JSON.stringify(v),
            ),
        );
      expect(find('p')).toMatchObject({ file: 'page', declarations: { 'margin-top': '0px' } });
      expect(find('.btn')).toMatchObject({
        layer: 'components',
        file: 'styles.css',
        important: ['color'],
      });
      expect(find('.card', { media: ['(prefers-reduced-motion: reduce)'] })?.text).toContain(
        'transition',
      );
      expect(find('&:hover')).toMatchObject({ within: ['.card'] });
      expect(find('.page')).toMatchObject({
        media: ['(min-width: 600px)'],
        supports: ['(display: grid)'],
      });
      expect(find('.title')?.container[0]).toContain('min-width: 300px');
      expect(await call('layers')).toEqual(['reset', 'base', 'components']);
      expect(await call('keyframes')).toMatchObject([
        { name: 'fade', steps: [{ key: '0%' }, { key: '100%' }] },
      ]);
    });

    it('changes an attribute, then reads what the page does with it (a theme switch)', async () => {
      await open(page('<div class="card">x</div>'), CSS);
      expect(await call('style', 'body', 'background-color')).toBe('rgb(255, 255, 255)');
      expect(await call('setAttr', 'html', 'data-theme', 'dark')).toBe(1);
      expect(await call('style', 'body', 'background-color')).toBe('rgb(0, 0, 0)');
      expect(await call('style', 'html', '--bg')).toBe('black');
      await call('setAttr', 'html', 'data-theme', null);
      expect(await call('style', 'body', 'background-color')).toBe('rgb(255, 255, 255)');
    });

    it("asks the browser's own form validation", async () => {
      await open(
        page(
          `<form><input id="email" type="email" required>
           <input id="code" pattern="[A-Z]{3}[0-9]{2}" required>
           <input id="age" type="number" min="18" max="65">
           <input id="terms" type="checkbox" required>
           <input id="free"></form>`,
        ),
      );
      expect(await call('validity', '#email')).toMatchObject({ valid: false, valueMissing: true });
      expect(await call('validity', '#email', 'nope')).toMatchObject({
        valid: false,
        typeMismatch: true,
      });
      expect(await call('validity', '#email', 'a@b.co')).toMatchObject({ valid: true });
      expect(await call('validity', '#code', 'abc12')).toMatchObject({ patternMismatch: true });
      expect(await call('validity', '#code', 'ABC12')).toMatchObject({ valid: true });
      expect(await call('validity', '#age', '12')).toMatchObject({ rangeUnderflow: true });
      expect(await call('validity', '#terms', true)).toMatchObject({ valid: true });
      expect(await call('validity', '#free')).toMatchObject({ valid: true });
    });
  });

  describe('a dom plugin, end to end (QuickJS checks over the real page)', () => {
    const plugin = () =>
      loadPlugin({
        'plugin.json': JSON.stringify({
          id: 'pages',
          version: '1.0.0',
          format: 1,
          title: 'Pages',
          summary: 'x',
          topics: ['html'],
          runtime: { kind: 'dom', checkLib: 'lib.js', timeoutMs: 10000 },
          offline: true,
        }),
        'lib.js': 'const near = (a, b) => Math.abs(a - b) <= 1;',
        'lessons/01-basics/lesson.md': [
          '---',
          'id: basics',
          'title: Basics',
          '---',
          '## step label',
          'title: Label the field',
          'kind: code',
          'lang: html',
          'check: script',
          '### task',
          'Label it.',
          '### hints',
          '1. Use a label.',
          '',
          '## step row',
          'title: A row from 768 px',
          'kind: code',
          'lang: css',
          'check: script',
          '### task',
          'Make it a row.',
          '### hints',
          '1. Use a media query.',
          '',
          '## step both',
          'title: Two files',
          'kind: code',
          'lang: html',
          'check: script',
          '### task',
          'Both.',
          '### hints',
          '1. Edit both files.',
        ].join('\n'),
        'lessons/01-basics/steps/01-label/starter.html': page('<input id="email" type="email">'),
        'lessons/01-basics/steps/01-label/solution.html': page(
          '<label for="email">Email</label><input id="email" type="email">',
        ),
        'lessons/01-basics/steps/01-label/checks.js': `export default async function check(ctx, t) {
          const name = await ctx.name('#email');
          t.equal(name, 'Email', 'The field is called "Email"', 'The email field has no name: a screen reader says only "edit text".');
          t.ok(ctx.html.includes('<input'), 'The source is there');
        }`,
        'lessons/01-basics/steps/02-row/index.html': page(
          '<div class="row"><p>A</p><p>B</p></div>',
          '<link rel="stylesheet" href="styles.css">',
        ),
        'lessons/01-basics/steps/02-row/starter.css':
          '.row { display: flex; flex-direction: column; }\n',
        'lessons/01-basics/steps/02-row/solution.css':
          '.row { display: flex; flex-direction: column; }\n@media (min-width: 768px) { .row { flex-direction: row; } }\n',
        'lessons/01-basics/steps/02-row/checks.js': `export default async function check(ctx, t) {
          const phone = await ctx.boxes('.row > p', { width: 375 });
          const wide = await ctx.boxes('.row > p', { width: 1280 });
          t.ok(phone[1].top > phone[0].top, 'Stacked on a phone');
          t.ok(near(wide[0].top, wide[1].top), 'Side by side on a laptop', 'At 1280 px the two paragraphs are still stacked.');
          t.ok(typeof ctx.css === 'string' && ctx.css.includes('.row'), 'ctx.css is the editor\\'s CSS');
        }`,
        'lessons/01-basics/steps/03-both/starter.html':
          '<!-- ==== file: index.html ==== -->\n' +
          page('<p>Hi</p>') +
          '\n/* ==== file: styles.css ==== */\np { color: black; }\n',
        'lessons/01-basics/steps/03-both/solution.html':
          '<!-- ==== file: index.html ==== -->\n' +
          page('<p class="note">Hi</p>') +
          '\n/* ==== file: styles.css ==== */\n.note { color: rgb(0, 128, 0); }\n',
        'lessons/01-basics/steps/03-both/checks.js': `export default async function check(ctx, t) {
          t.equal(await ctx.style('p', 'color'), 'rgb(0, 128, 0)', 'The note is green');
          t.equal(Object.keys(ctx.files), ['index.html', 'styles.css'], 'Two files in the editor');
        }`,
      });

    it('passes every solution and fails every starter, by reading the rendered page', async () => {
      const p = plugin();
      const checker = await createNodeChecker(p, { page: b.host });
      for (const step of p.lessons[0]!.steps) {
        const good = await checker.check(step, step.solution ?? '');
        expect(
          good.checks.filter((c) => !c.ok),
          step.id,
        ).toEqual([]);
        expect(good.passed, step.id).toBe(true);
        const bad = await checker.check(step, step.starter ?? '');
        expect(bad.passed, step.id).toBe(false);
      }
      const label = await checker.check(p.lessons[0]!.steps[0]!, p.lessons[0]!.steps[0]!.starter!);
      expect(label.checks[0]).toMatchObject({
        ok: false,
        expected: '"Email"',
        got: '""',
        message: 'The email field has no name: a screen reader says only "edit text".',
      });
      expect(b.host.requests).toEqual([]);
      // Each run takes its frames away.
      expect(await b.page.evaluate(() => document.querySelectorAll('iframe').length)).toBe(0);
    });

    it('turns a check that asks nonsense into one red line, not a crash', async () => {
      const p = plugin();
      const step = {
        ...p.lessons[0]!.steps[0]!,
        checks: `export default async function check(ctx, t) { await ctx.count('p['); }`,
      };
      const r = await createNodeChecker(p, { page: b.host }).then((c) => c.check(step, '<p>x</p>'));
      expect(r.passed).toBe(false);
      expect(r.checks[0]!.message).toMatch(/not a selector/);
    });

    it('refuses a dom plugin without a browser', async () => {
      await expect(createNodeChecker(plugin())).rejects.toThrow(/checked in a browser/);
    });
  });

  it('looks inside a template, whose content is not part of the document', async () => {
    await open(
      page(
        '<ul id="jobs"></ul><template id="row"><li class="job"><h2>x</h2><img src="a.png" alt=""></li></template>',
      ),
    );
    expect(await call('count', 'li.job')).toBe(0);
    expect(await call('count', 'li.job', { template: '#row' })).toBe(1);
    expect(await call('el', 'li.job', { template: '#row' })).toMatchObject({
      children: ['h2', 'img'],
    });
    await expect(call('count', 'li', { template: '#nope' })).rejects.toThrow(/no <template>/);
  });

  describe("the live preview's frame (forms allowed, guarded from outside)", () => {
    const PREVIEW = page(
      `<a id="out" href="http://evil.test/link">Out</a>
       <a id="self" href="http://evil.test/self" target="_self">Out, same frame</a>
       <a id="skip" href="#end">Skip</a>
       <form id="f" action="http://evil.test/form" method="post">
         <input id="email" name="email" type="email" required>
         <button id="send">Send</button>
       </form>
       <button id="open" type="button" commandfor="confirm" command="show-modal">Open</button>
       <dialog id="confirm"><form method="dialog"><button id="keep" value="keep">Keep</button></form></dialog>
       <div style="height: 2000px"></div><p id="end" tabindex="-1">End</p>
       <script>parent.pwned = 'preview script';</script>`,
    );

    const show = async (host: BrowserHost, guard: boolean) => {
      const doc = buildPageDocument({ html: PREVIEW, css: null, files: [] }, { interactive: true });
      await host.page.evaluate(
        async ([html, sandbox, guarded]) => {
          document.querySelector('#preview')?.remove();
          const f = document.createElement('iframe');
          f.id = 'preview';
          f.setAttribute('sandbox', sandbox as string);
          f.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px;border:0';
          f.srcdoc = html as string;
          const loaded = new Promise((r) => f.addEventListener('load', r, { once: true }));
          document.body.appendChild(f);
          await loaded;
          type Guard = { __offerpathGuard(doc: Document): void };
          if (guarded) (globalThis as unknown as Guard).__offerpathGuard(f.contentDocument!);
        },
        [doc, PAGE_PREVIEW_SANDBOX, guard] as const,
      );
      return host.page.frameLocator('#preview');
    };
    const url = (host: BrowserHost) =>
      host.page.evaluate(() => {
        try {
          return (document.querySelector('#preview') as HTMLIFrameElement).contentDocument?.URL;
        } catch {
          return 'gone';
        }
      });

    for (const [name, csp] of [
      ['under the desktop policy', 'desktop'],
      ['in an app without a policy (the web app)', null],
    ] as const) {
      it(`keeps clicks on the page and sends nothing, ${name}`, async () => {
        const host = csp ? b : await openBrowserHost(script, null);
        try {
          const frame = await show(host, true);
          await frame.locator('#out').click();
          await frame.locator('#self').click();
          // A link to a place on the page scrolls there.
          await frame.locator('#skip').click();
          expect(
            await host.page.evaluate(
              () =>
                (document.querySelector('#preview') as HTMLIFrameElement).contentWindow!.scrollY,
            ),
          ).toBeGreaterThan(500);
          // The browser validates the form; a valid one still goes nowhere.
          await frame.locator('#send').click();
          expect(
            await host.page.evaluate(() =>
              (document.querySelector('#preview') as HTMLIFrameElement)
                .contentDocument!.querySelector('#email')!
                .matches(':invalid'),
            ),
          ).toBe(true);
          await frame.locator('#email').fill('asha@example.com');
          await frame.locator('#send').click();
          await host.page.waitForTimeout(300);
          expect(await url(host)).toBe('about:srcdoc');
          expect(host.host.requests).toEqual([]);
          expect(
            await host.page.evaluate(() => (window as unknown as { pwned?: string }).pwned ?? null),
          ).toBeNull();
        } finally {
          if (!csp) await host.close();
        }
      });

      it(`sends nothing even without the guard: the sandbox and the policy hold, ${name}`, async () => {
        const host = csp ? b : await openBrowserHost(script, null);
        try {
          const frame = await show(host, false);
          // Links target a new window by default, which the sandbox refuses to open.
          await frame.locator('#out').click();
          await frame.locator('#email').fill('asha@example.com');
          // The policy's form-action 'none' stops the form.
          await frame.locator('#send').click();
          await host.page.waitForTimeout(300);
          expect(await url(host)).toBe('about:srcdoc');
          expect(host.host.requests).toEqual([]);
        } finally {
          if (!csp) await host.close();
        }
      });
    }

    it('opens a dialog from its button and closes it from its form, without any script', async () => {
      const frame = await show(b, true);
      await frame.locator('#open').click();
      const state = () =>
        b.page.evaluate(() => {
          const d = (
            document.querySelector('#preview') as HTMLIFrameElement
          ).contentDocument!.querySelector('dialog')!;
          return { open: d.open, modal: d.matches(':modal'), value: d.returnValue };
        });
      expect(await state()).toMatchObject({ open: true, modal: true });
      await frame.locator('#keep').click();
      expect(await state()).toMatchObject({ open: false, value: 'keep' });
    });
  });

  it('builds the page of a step the same way for checks and the preview', () => {
    const src = pageSource({ lang: 'css', extra: { 'index.html': page('<p>x</p>') } }, 'p {}');
    expect(src.css).toBe('p {}');
    expect(src.html).toContain('<p>x</p>');
  });
});
