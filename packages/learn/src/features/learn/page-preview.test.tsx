import { allPassed, PAGE_CSP, type CheckRun, type LearnSummary } from '@offerpath/playgrounds';
import type { PluginRunner, TailwindService } from '@offerpath/playgrounds/browser';
import { EditorView } from '@codemirror/view';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../../__tests__/harness';

import { LearnDepsProvider, type LearnDeps } from './deps';
import { PREVIEW_AFTER_MS } from './PagePreview';
import { LearnPluginsPage } from './PluginsPage';
import { LearnStepPage } from './StepPage';

// jsdom has no layout: CodeMirror asks a text range for its boxes when an editor is replaced.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;

const PAGE = [
  '<!doctype html>',
  '<html lang="en">',
  '<head>',
  '<title>Cards</title>',
  '<link rel="stylesheet" href="styles.css">',
  '</head>',
  '<body><div class="row"><p>A</p><p>B</p></div></body>',
  '</html>',
  '',
].join('\n');

/** A page plugin: a CSS step that styles a given page, and a step with two files. */
const files: Record<string, string> = {
  'plugin.json': JSON.stringify({
    id: 'css',
    version: '1.0.0',
    format: 1,
    title: 'CSS',
    summary: 'Layout.',
    topics: ['css'],
    runtime: { kind: 'dom' },
    offline: true,
  }),
  'lessons/01-flex/lesson.md': [
    '---',
    'id: flex',
    'title: Flexbox',
    '---',
    '## step row',
    'title: A row of cards',
    'kind: code',
    'lang: css',
    'check: script',
    '',
    '### task',
    'Put the cards in a row.',
    '### hints',
    '1. The parent decides how its children are laid out.',
    '',
    '## step both',
    'title: Two files',
    'kind: code',
    'lang: html',
    'check: script',
    '',
    '### task',
    'Edit both files.',
    '### hints',
    '1. One tab per file.',
  ].join('\n'),
  'lessons/01-flex/steps/01-row/index.html': PAGE,
  'lessons/01-flex/steps/01-row/preview.json': '{ "size": "tablet" }',
  'lessons/01-flex/steps/01-row/starter.css': '.row { display: block; }\n',
  'lessons/01-flex/steps/01-row/solution.css': '.row { display: flex; }\n',
  'lessons/01-flex/steps/01-row/checks.js': 'export default async function check() {}',
  'lessons/01-flex/steps/02-both/starter.html': `<!-- ==== file: index.html ==== -->\n${PAGE}\n/* ==== file: styles.css ==== */\n.row { color: red; }\n`,
  'lessons/01-flex/steps/02-both/solution.html': `<!-- ==== file: index.html ==== -->\n${PAGE}\n/* ==== file: styles.css ==== */\n.row { color: green; }\n`,
  'lessons/01-flex/steps/02-both/checks.js': 'export default async function check() {}',
};

/** A runner that passes when the CSS makes the row a flex container. */
function fakeRunner(): PluginRunner & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    warm: () => undefined,
    dispose: () => undefined,
    async check(_step, code): Promise<CheckRun> {
      calls.push(code);
      const ok = code.includes('display: flex');
      const checks = [
        ok
          ? { id: 'row', label: 'The cards sit in a row', ok: true }
          : { id: 'row', label: 'The cards sit in a row', ok: false, message: 'They are stacked.' },
      ];
      return { passed: allPassed(checks), checks, output: [], ms: 9 };
    },
  };
}

const day = { date: '2026-12-30', minutes: 0, steps: 0, goalMet: false };
const summary: LearnSummary = {
  goalMinutes: 20,
  today: day,
  streak: { current: 1, freeDaysLeft: 1, metToday: false },
  days: [day],
  progress: [],
  installed: null,
  review: [],
};

function routes(): RequestMock {
  const request: RequestMock = vi.fn();
  request.mockImplementation(async (path: string) => {
    if (path.startsWith('/playgrounds/summary')) return summary;
    if (path === '/interview-preps') return { preps: [] };
    if (path.includes('/events')) return { progress: {}, today: day, streak: summary.streak };
    throw new Error(`unrouted ${path}`);
  });
  return request;
}

function renderStep(stepId: string, runner = fakeRunner()) {
  const deps: Partial<LearnDeps> = { loadFiles: async () => files, createRunner: () => runner };
  renderLearn(
    <LearnDepsProvider deps={deps}>
      <LearnStepPage pluginId="css" lessonId="flex" stepId={stepId} />
    </LearnDepsProvider>,
    { request: routes() },
  );
  return runner;
}

const frame = () => screen.getByTitle('Live preview of your page') as HTMLIFrameElement;
const settle = () => act(() => new Promise((r) => setTimeout(r, PREVIEW_AFTER_MS + 60)));

describe('a page step (HTML, CSS)', () => {
  it('shows the page live in a sandboxed frame, with the policy first in its document', async () => {
    renderStep('row');
    expect(await screen.findByRole('heading', { name: 'A row of cards' })).toBeInTheDocument();
    const preview = frame();
    // No scripts, popups or navigation: only same-origin (to read and scroll it) and forms (never sent).
    expect(preview.getAttribute('sandbox')).toBe('allow-same-origin allow-forms');
    const doc = preview.getAttribute('srcdoc')!;
    expect(
      doc.startsWith(
        '<!doctype html><meta data-offerpath="policy" http-equiv="Content-Security-Policy"',
      ),
    ).toBe(true);
    expect(doc).toContain(PAGE_CSP);
    // The step's own HTML with the editor's CSS in place of its link to styles.css.
    expect(doc).toContain('<div class="row">');
    expect(doc).toContain('<style data-file="styles.css">\n.row { display: block; }');
    expect(doc).not.toContain('<link');
  });

  it("switches between a phone, a tablet and a laptop, and the page's own colours", async () => {
    renderStep('row');
    await screen.findByRole('heading', { name: 'A row of cards' });
    const widths = screen.getByRole('radiogroup', { name: 'Preview width' });
    // The step asked for a tablet (preview.json).
    expect(within(widths).getByRole('radio', { name: 'Tablet' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(frame().style.width).toBe('768px');
    fireEvent.click(within(widths).getByRole('radio', { name: 'Phone' }));
    expect(frame().style.width).toBe('375px');
    fireEvent.click(within(widths).getByRole('radio', { name: 'Desktop' }));
    expect(frame().style.width).toBe('1280px');
    expect(screen.getByText(/1280 px wide/)).toBeInTheDocument();

    // Learn is dark: a page without colours gets the browser's dark defaults, until asked otherwise.
    expect(frame().getAttribute('srcdoc')).toContain('name="color-scheme" content="dark"');
    fireEvent.click(
      screen.getByRole('button', { name: /Page colours: the browser’s dark defaults/ }),
    );
    expect(frame().getAttribute('srcdoc')).not.toContain('color-scheme');
  });

  it('shows the HTML a CSS step styles as a tab to read', async () => {
    renderStep('row');
    await screen.findByRole('heading', { name: 'A row of cards' });
    const tabs = screen.getByRole('tablist', { name: 'Files of this step' });
    expect(within(tabs).getByRole('tab', { name: 'styles.css' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.click(within(tabs).getByRole('tab', { name: 'index.html · to read' }));
    expect(
      screen.getByRole('textbox', { name: 'A row of cards: index.html (to read)' }),
    ).toHaveTextContent('<div class="row">');
    expect(screen.getByRole('textbox', { name: /index.html/ })).toHaveAttribute(
      'aria-readonly',
      'true',
    );
  });

  it('follows the editor a moment after typing, and checks the same buffer', async () => {
    const runner = renderStep('row');
    await screen.findByRole('heading', { name: 'A row of cards' });
    expect(await screen.findByText('They are stacked.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Hint$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Solution' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Put it in the editor' }));
    await settle();
    expect(frame().getAttribute('srcdoc')).toContain('.row { display: flex; }');
    expect(await screen.findByText('Step done.')).toBeInTheDocument();
    expect(runner.calls.at(-1)).toBe('.row { display: flex; }\n');
  });

  it('gives each file of a two-file step its own tab over one buffer', async () => {
    const runner = renderStep('both');
    await screen.findByRole('heading', { name: 'Two files' });
    const tabs = screen.getByRole('tablist', { name: 'Files of this step' });
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['index.html', 'styles.css']);
    expect(screen.getByRole('textbox', { name: 'Two files: index.html' })).toHaveTextContent(
      '<div class="row">',
    );
    fireEvent.click(within(tabs).getByRole('tab', { name: 'styles.css' }));
    expect(screen.getByRole('textbox', { name: 'Two files: styles.css' })).toHaveTextContent(
      '.row { color: red; }',
    );
    // The preview and the runner get both files: the page with the CSS in it, and the buffer as written.
    expect(frame().getAttribute('srcdoc')).toContain(
      '<style data-file="styles.css">\n.row { color: red; }',
    );
    await waitFor(() => expect(runner.calls.length).toBeGreaterThan(0));
    expect(runner.calls.at(-1)).toBe(files['lessons/01-flex/steps/02-both/starter.html']);
  });
});

/** The Tailwind plugin: the same steps with `runtime.styles`, and a file to read beside them. */
const tailwindFiles: Record<string, string> = {
  ...files,
  'plugin.json': files['plugin.json']!.replace(
    '"kind":"dom"',
    '"kind":"dom","styles":"tailwind"',
  ),
  'lessons/01-flex/steps/01-row/panel.js': "export const panel = 'p-4';\n",
};

/** A compiler that knows one mistake, one unknown class and one utility. */
function fakeTailwind() {
  const released = vi.fn();
  const service: TailwindService = {
    warm: () => undefined,
    release: released,
    async compile(source) {
      if (source.css?.includes('oops'))
        return { css: '', error: 'Cannot apply unknown utility class `oops`', unknown: [] };
      return {
        css: `@layer utilities {\n  .p-4 {\n    padding: 1rem;\n  }\n}\n/* made from: ${source.css?.trim()} */`,
        unknown: source.css?.includes('flex') ? [] : ['row'],
      };
    },
  };
  return { service, released };
}

describe('a Tailwind step', () => {
  function renderTailwind() {
    const tailwind = fakeTailwind();
    const runner = fakeRunner();
    const view = renderLearn(
      <LearnDepsProvider
        deps={{
          loadFiles: async () => tailwindFiles,
          createRunner: () => runner,
          acquireTailwind: () => tailwind.service,
        }}
      >
        <LearnStepPage pluginId="css" lessonId="flex" stepId="row" />
      </LearnDepsProvider>,
      { request: routes() },
    );
    return { ...tailwind, view };
  }

  it('previews the compiled CSS, shows it, and names a class without CSS', async () => {
    const { released, view } = renderTailwind();
    await screen.findByRole('heading', { name: 'A row of cards' });
    await waitFor(() => expect(frame().getAttribute('srcdoc')).toContain('padding: 1rem;'));
    const doc = frame().getAttribute('srcdoc')!;
    expect(doc).toContain(PAGE_CSP);
    expect(doc).toContain('<style data-file="styles.css">\n@layer utilities');
    expect(screen.getByLabelText('Generated CSS').textContent).toBe('.p-4 {\n  padding: 1rem;\n}');
    expect(screen.getByText(/No CSS for:/)).toHaveTextContent('No CSS for: row.');
    // A file the step only shows is a tab to read.
    const tabs = screen.getByRole('tablist', { name: 'Files of this step' });
    expect(within(tabs).getByRole('tab', { name: 'panel.js · to read' })).toBeInTheDocument();
    view.unmount();
    expect(released).toHaveBeenCalledTimes(1);
  });

  it('keeps the last good page while the CSS has a mistake', async () => {
    localStorage.clear();
    renderTailwind();
    await screen.findByRole('heading', { name: 'A row of cards' });
    await waitFor(() => expect(frame().getAttribute('srcdoc')).toContain('padding: 1rem;'));
    const editor = screen.getByRole('textbox', { name: 'A row of cards: styles.css' });
    const view = EditorView.findFromDOM(editor)!;
    act(() => view.dispatch({ changes: { from: 0, insert: '.a { @apply oops; }\n' } }));
    await settle();
    expect(await screen.findByText(/Cannot apply unknown utility class/)).toBeInTheDocument();
    expect(frame().getAttribute('srcdoc')).toContain('padding: 1rem;');
    expect(frame().getAttribute('srcdoc')).not.toContain('oops');
    expect(screen.queryByText(/No CSS for:/)).toBeNull();
  });
});

describe('the library', () => {
  it('says a page plugin runs in the app, with a live preview', async () => {
    renderLearn(<LearnPluginsPage />, { request: routes() });
    const card = await screen.findByRole('article', { name: 'HTML for interviews' });
    expect(within(card).getByText('Works offline')).toBeInTheDocument();
  });
});
