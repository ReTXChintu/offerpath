import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { buildPageDocument } from '../dom/files';
import type { ElementInfo } from '../dom/reader';
import { loadPlugin } from '../loader';
import { createNodeChecker } from '../node';
import { compileTailwind } from '../tailwind/load';
import { withTailwind } from '../tailwind/page';

import {
  buildReaderScript,
  chromiumInstalled,
  openBrowserHost,
  type BrowserHost,
} from './browser-host';

/** Tailwind pages in a real Chromium, under the desktop's policy (see dom-page.test.ts). */
const run = chromiumInstalled() || !!process.env.CI;

describe.skipIf(!run)('a Tailwind page in Chromium', () => {
  let b: BrowserHost;
  const open = (html: string, css: string | null = null) =>
    withTailwind(b.host, compileTailwind).open({
      html,
      css,
      files: [{ name: 'index.html', text: html }],
    });
  const call = <T>(op: string, ...args: unknown[]) => b.host.call(op, args) as Promise<T>;

  beforeAll(async () => {
    b = await openBrowserHost(await buildReaderScript());
  });
  afterAll(async () => {
    await b?.close();
  });

  it('is laid out by the utilities, at the real widths', async () => {
    const opened = await open(
      '<main class="grid gap-4 md:grid-cols-2"><p class="p-4">A</p><p class="p-4 text-wat">B</p></main>',
    );
    expect(opened).toMatchObject({ unknown: ['text-wat'] });
    expect(await call('style', 'p', 'padding-left')).toBe('16px');
    const tops = async (width: number) =>
      new Set((await call<{ top: number }[]>('boxes', 'p', { width })).map((x) => x.top)).size;
    expect(await tops(375)).toBe(2);
    expect(await tops(768)).toBe(1);
    expect(b.host.requests).toEqual([]);
  });

  it('forces hover, focus and active, with transitions ended and the ancestors hovered too', async () => {
    await open(
      `<div id="card" class="group p-4"><a id="link" href="#" class="underline-offset-2 group-hover:underline">x</a></div>
       <button id="b" class="bg-black transition duration-1000 hover:bg-white active:opacity-50 focus-visible:outline-4 focus:p-9">go</button>
       <form id="f" class="focus-within:p-8"><input id="i"></form>`,
    );
    const style = (sel: string, prop: string) => call<string>('style', sel, prop);
    const rest = await style('#b', 'background-color');
    await call('force', '#b', 'hover');
    expect(await style('#b', 'background-color')).not.toBe(rest);
    expect(await style('#b', 'opacity')).toBe('1');
    await call('force', '#b', 'active');
    expect(await style('#b', 'opacity')).toBe('0.5');
    await call('force', '#b', 'focus-visible');
    expect(await style('#b', 'outline-width')).toBe('4px');
    expect(await style('#b', 'padding-left')).toBe('36px');
    // Focus with a mouse shows no ring on a button.
    await call('force', '#b', 'focus');
    expect(await style('#b', 'outline-style')).toBe('none');
    await call('force', '#link', 'hover');
    expect(await style('#link', 'text-decoration-line')).toBe('underline');
    await call('force', '#i', 'focus');
    expect(await style('#f', 'padding-left')).toBe('32px');
    await call('force', '#b', null);
    expect(await style('#b', 'background-color')).toBe(rest);
    expect(await style('#f', 'padding-left')).toBe('0px');
    // The mark is ours: a check never sees it.
    await call('force', '#b', 'hover');
    expect(Object.keys((await call<ElementInfo>('el', '#b')).attrs)).toEqual(['id', 'class']);
    await expect(call('force', '#b', 'visited')).rejects.toThrow(/can't be forced/);
  });

  it('answers prefers-* and hover queries by itself, never by this computer', async () => {
    await b.page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    try {
      await open(
        '<p class="p-1 dark:p-2 motion-reduce:m-3 motion-safe:m-4 contrast-more:border-4">x</p>',
      );
      const read = () => call('style', 'p', ['padding-left', 'margin-left', 'border-left-width']);
      const light = { 'padding-left': '4px', 'margin-left': '16px', 'border-left-width': '0px' };
      expect(await read()).toEqual(light);
      await call('emulate', { scheme: 'dark', motion: 'reduce', contrast: 'more' });
      expect(await read()).toEqual({
        'padding-left': '8px',
        'margin-left': '12px',
        'border-left-width': '4px',
      });
      await call('emulate', {});
      expect(await read()).toEqual(light);
    } finally {
      await b.page.emulateMedia({ colorScheme: null, reducedMotion: null });
    }
  });

  it('measures contrast in oklch colours', async () => {
    await open('<p class="bg-white text-black">x</p><b class="bg-white text-gray-300">y</b>');
    expect(await call('contrast', 'p')).toMatchObject({ ratio: 21, aa: true });
    expect(await call('contrast', 'b')).toMatchObject({ aa: false });
  });

  it('follows the frame’s colour scheme in the preview', async () => {
    const { css } = await compileTailwind({
      html: '<p class="p-1 dark:p-2">x</p>',
      css: null,
      files: [],
    });
    const doc = buildPageDocument(
      { html: '<p class="p-1 dark:p-2">x</p>', css, files: [] },
      { scheme: 'dark' },
    );
    const padding = await b.page.evaluate(async (srcdoc) => {
      const read = async (scheme: string) => {
        const frame = document.createElement('iframe');
        frame.setAttribute('sandbox', 'allow-same-origin');
        frame.style.colorScheme = scheme;
        frame.srcdoc = srcdoc;
        await new Promise((r) => {
          frame.onload = r;
          document.body.append(frame);
        });
        const p = frame.contentDocument!.querySelector('p')!;
        const value = frame.contentWindow!.getComputedStyle(p).paddingLeft;
        frame.remove();
        return value;
      };
      return { dark: await read('dark'), light: await read('light') };
    }, doc);
    expect(padding).toEqual({ dark: '8px', light: '4px' });
  });

  it('checks a step end to end, and makes a CSS mistake one red line', async () => {
    const plugin = loadPlugin({
      'plugin.json': JSON.stringify({
        id: 'tw',
        version: '1.0.0',
        format: 1,
        title: 'Tailwind',
        summary: 'x',
        topics: ['tailwind css'],
        runtime: { kind: 'dom', styles: 'tailwind', timeoutMs: 10000 },
        offline: true,
      }),
      'lessons/01-a/lesson.md':
        '---\nid: a\ntitle: A\n---\n## step b\ntitle: B\nkind: code\nlang: css\ncheck: script\n### task\nx\n### hints\n1. y',
      'lessons/01-a/steps/01-b/index.html': '<p class="bg-brand oops">x</p>',
      'lessons/01-a/steps/01-b/starter.css': '@import "tailwindcss";\n',
      'lessons/01-a/steps/01-b/solution.css':
        '@import "tailwindcss";\n@theme { --color-brand: rgb(1 2 3); }\n',
      'lessons/01-a/steps/01-b/checks.js': `export default async function check(ctx, t) {
        t.equal(await ctx.style('p', 'background-color'), 'rgb(1, 2, 3)', 'brand');
        t.equal(ctx.unknown, ['oops'], 'unknown');
        t.ok(ctx.output.includes('.bg-brand') && !ctx.css.includes('.bg-brand'), 'output and source');
      }`,
    });
    const checker = await createNodeChecker(plugin, { page: b.host });
    const step = plugin.lessons[0]!.steps[0]!;
    expect(await checker.check(step, step.solution!)).toMatchObject({ passed: true });
    expect(await checker.check(step, step.starter!)).toMatchObject({ passed: false });
    const broken = await checker.check(step, '@import "tailwindcss";\n.a { @apply nope; }');
    expect(broken.checks).toEqual([
      expect.objectContaining({ label: 'Your CSS compiles', ok: false }),
    ]);
    expect(broken.checks[0]!.message).toMatch(/nope/);
  });
});
