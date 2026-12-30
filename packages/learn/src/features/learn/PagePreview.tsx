import {
  buildPageDocument,
  PAGE_PREVIEW_SANDBOX,
  PAGE_WIDTHS,
  pageSource,
  type PageSize,
  type Step,
} from '@offerpath/playgrounds';
import { IconButton, SegmentedControl, useTheme } from '@offerpath/ui';
import { useEffect, useMemo, useRef, useState } from 'react';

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

/** Links inside the preview go nowhere, except to a place on the same page (`#main`). */
function keepOnPage(event: Event) {
  const target = event.target as Element | null;
  const link = target?.closest?.('a[href], area[href]');
  if (!link) return;
  if (!(link.getAttribute('href') ?? '').trim().startsWith('#')) event.preventDefault();
}

/** A form is validated by the browser, then goes nowhere. */
const neverSend = (event: Event) => event.preventDefault();

/**
 * The learner's page, live, beside the editor (docs/learn.md, "Pages in a
 * real browser engine"): the same document the checks read, in a sandboxed
 * frame with its own policy, so nothing in it runs or loads. The frame has
 * the real width of a phone, a tablet or a laptop (media queries answer to
 * it) and is scaled down to fit when the panel is narrower.
 */
export function PagePreview({ step, code }: { step: Step; code: string }) {
  const { preference } = useTheme();
  const [size, setSize] = useState<PageSize>(() => firstSize(step));
  // Learn is dark unless the user chose Light; a page with no colours of its own follows.
  const [scheme, setScheme] = useState<'light' | 'dark'>(preference === 'light' ? 'light' : 'dark');
  const [shown, setShown] = useState(code);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(code), PREVIEW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [code]);
  const html = useMemo(
    () => buildPageDocument(pageSource(step, shown), { scheme }),
    [step, shown, scheme],
  );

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
  // Typing reloads the page; it stays where the learner had scrolled to.
  const scrolled = useRef(0);
  const onLoad = () => {
    const win = frame.current?.contentWindow;
    const doc = frame.current?.contentDocument;
    if (!win || !doc) return;
    doc.addEventListener('click', keepOnPage, true);
    doc.addEventListener('submit', neverSend, true);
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
      <p className="t-caption lp-faint lp-preview-note">
        Your page in the browser engine, as you type. Scripts, links to other pages and network
        requests are switched off, so images by address show their alt text.
        {scheme === 'dark'
          ? ' A page that sets no colours is shown with the browser’s dark defaults; the checks read it with the light ones.'
          : ''}
      </p>
    </div>
  );
}
