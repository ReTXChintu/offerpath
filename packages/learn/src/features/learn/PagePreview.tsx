import {
  buildPageDocument,
  PAGE_PREVIEW_SANDBOX,
  PAGE_WIDTHS,
  pageSource,
  utilitiesCss,
  type PageSize,
  type PageSource,
  type Step,
  type TailwindResult,
} from '@offerpath/playgrounds';
import { emulateScheme, guardPreviewDocument, previewIsOurs } from '@offerpath/playgrounds/browser';
import { IconButton, SegmentedControl, useTheme } from '@offerpath/ui';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useLearnDeps } from './deps';

/** How long the keyboard rests before the preview shows what was typed. */
export const PREVIEW_AFTER_MS = 250;

const SIZES: readonly { value: PageSize; label: string }[] = [
  { value: 'phone', label: 'Phone' },
  { value: 'tablet', label: 'Tablet' },
  { value: 'desktop', label: 'Desktop' },
];

/** The width a step's preview opens at: its `preview.json` (`{ "size": "desktop" }`), else a phone. */
function firstSize(step: Step): PageSize {
  try {
    const size = (JSON.parse(step.extra['preview.json'] ?? '{}') as { size?: string }).size;
    if (size === 'phone' || size === 'tablet' || size === 'desktop') return size;
  } catch {
    // A broken preview.json only loses the step's preferred width.
  }
  return 'phone';
}

/**
 * A Tailwind page's CSS, compiled in the app's worker after each change.
 * `page` is the last source that compiled, with its CSS: a half-typed rule
 * shows its message and leaves the page as it was.
 */
function useTailwind(source: PageSource, on: boolean) {
  const { acquireTailwind } = useLearnDeps();
  const [made, setMade] = useState<{ page: PageSource | null; result: TailwindResult | null }>({
    page: null,
    result: null,
  });
  const service = useRef<ReturnType<typeof acquireTailwind> | null>(null);
  useEffect(() => {
    if (!on) return;
    const mine = acquireTailwind();
    service.current = mine;
    return () => {
      service.current = null;
      mine.release();
    };
  }, [on, acquireTailwind]);
  useEffect(() => {
    let stale = false;
    void service.current?.compile(source).then((result) => {
      if (stale) return;
      setMade((before) => ({
        page: result.error ? before.page : { ...source, css: result.css },
        result,
      }));
    });
    return () => {
      stale = true;
    };
  }, [on, source]);
  return made;
}

/**
 * The learner's page, live, beside the editor (docs/learn.md, "Pages in a
 * real browser engine"): the same document the checks read, in a sandboxed
 * frame with its own policy, so nothing in it runs or loads. The frame has
 * the real width of a phone, a tablet or a laptop (media queries answer to
 * it) and is scaled down to fit when the panel is narrower.
 */
export function PagePreview({
  step,
  code,
  tailwind = false,
}: {
  step: Step;
  code: string;
  /** The step's CSS is Tailwind's: it is compiled before the page is shown. */
  tailwind?: boolean;
}) {
  const { preference } = useTheme();
  const [size, setSize] = useState<PageSize>(() => firstSize(step));
  // Learn is dark unless the user chose Light; a page with no colours of its own follows.
  const [scheme, setScheme] = useState<'light' | 'dark'>(preference === 'light' ? 'light' : 'dark');
  const [shown, setShown] = useState(code);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(code), PREVIEW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [code]);
  const source = useMemo(() => pageSource(step, shown), [step, shown]);
  const made = useTailwind(source, tailwind);
  const page = tailwind ? made.page : source;
  const html = useMemo(
    () => (page ? buildPageDocument(page, { scheme, interactive: true }) : ''),
    [page, scheme],
  );
  const utilities = useMemo(() => utilitiesCss(made.page?.css ?? ''), [made.page]);

  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => setRoom({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const width = PAGE_WIDTHS[size];
  const scale = room.width > 0 ? Math.min(1, room.width / width) : 1;
  const height = room.height > 0 ? Math.round(room.height / scale) : 480;
  const left = Math.max(0, Math.round((room.width - width * scale) / 2));

  const frame = useRef<HTMLIFrameElement>(null);
  const [reloads, setReloads] = useState(0);
  // Typing reloads the page; it stays where the learner had scrolled to.
  const scrolled = useRef(0);
  const onLoad = () => {
    const el = frame.current;
    if (!el) return;
    if (!previewIsOurs(el)) {
      // The frame went somewhere else (it should never): put the page back.
      setReloads((n) => (n < 3 ? n + 1 : n));
      return;
    }
    const win = el.contentWindow;
    const doc = el.contentDocument;
    if (!win || !doc) return;
    // Links stay on the page and forms are never sent (the guard runs from out here).
    guardPreviewDocument(doc);
    // `dark:` classes follow the switch above, whatever this computer is set to.
    if (tailwind) emulateScheme(doc, scheme);
    win.scrollTo(0, scrolled.current);
    win.addEventListener(
      'scroll',
      () => {
        scrolled.current = win.scrollY;
      },
      { passive: true },
    );
  };

  return (
    <div className="lp-preview" data-testid="page-preview">
      <div className="lp-preview-bar">
        <strong className="t-small">Preview</strong>
        <span className="t-caption lp-faint" aria-live="polite">
          {width} px wide{scale < 1 ? ` · shown at ${Math.round(scale * 100)}%` : ''}
        </span>
        <span className="lp-preview-tools">
          <SegmentedControl<PageSize>
            label="Preview width"
            value={size}
            onChange={setSize}
            options={SIZES}
          />
          <IconButton
            size="sm"
            icon={scheme === 'dark' ? 'moon' : 'sun'}
            label={
              scheme === 'dark'
                ? 'Page colours: the browser’s dark defaults. Switch to light'
                : 'Page colours: the browser’s light defaults. Switch to dark'
            }
            onClick={() => setScheme((s) => (s === 'dark' ? 'light' : 'dark'))}
          />
        </span>
      </div>
      <div className="lp-preview-stage" ref={stage}>
        <iframe
          key={reloads}
          ref={frame}
          title="Live preview of your page"
          sandbox={PAGE_PREVIEW_SANDBOX}
          srcDoc={html}
          onLoad={onLoad}
          style={{
            width,
            height,
            left,
            transform: scale < 1 ? `scale(${scale})` : undefined,
            // The frame and its page agree on the scheme, so the page's canvas is the
            // frame's own background: white, or the browser's dark grey.
            colorScheme: scheme,
            background: scheme === 'dark' ? '#121212' : '#fff',
          }}
        />
      </div>
      {tailwind && made.result?.error && (
        <p className="t-small lp-preview-error" role="status">
          Tailwind can&apos;t compile this yet: {made.result.error}
        </p>
      )}
      {tailwind && !made.result?.error && !!made.result?.unknown.length && (
        <p className="t-small lp-muted lp-preview-note" role="status">
          No CSS for: <code>{made.result.unknown.join(' ')}</code>. Tailwind itself says nothing
          about such a class. It is fine for a name that only marks an element. Otherwise it is a
          typo, a token the theme doesn&apos;t have, or a name the scanner never saw.
        </p>
      )}
      {tailwind && utilities && (
        <details className="lp-preview-css">
          <summary className="t-small">The CSS Tailwind made from your classes</summary>
          {/* Scrolls, so the keyboard must reach it. */}
          <pre tabIndex={0} aria-label="Generated CSS">
            {utilities}
          </pre>
        </details>
      )}
      <p className="t-caption lp-faint lp-preview-note">
        Your page in the browser engine, as you type. Scripts, links to other pages and network
        requests are switched off, so images by address show their alt text.
        {tailwind
          ? ' The sun and moon button stands for the system’s dark mode, which “dark:” classes follow unless styles.css says otherwise.'
          : ''}
        {scheme === 'dark'
          ? ' A page that sets no colours is shown with the browser’s dark defaults; the checks read it with the light ones.'
          : ''}
      </p>
    </div>
  );
}
