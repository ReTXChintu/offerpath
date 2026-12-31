/**
 * The live preview's guard (docs/learn.md, "Pages in a real browser engine").
 *
 * The preview frame is sandboxed and its page carries a policy, so no script
 * runs in it and it loads nothing. A person can still click in it. This keeps
 * those clicks inside the page: a link to another address goes nowhere, a
 * link to a place on the same page scrolls there, and a form is validated by
 * the browser and then not sent. The listeners belong to the app (they are
 * added from outside the frame), so they run although the page's own scripts can't.
 */

function onClick(event: Event) {
  const doc = event.currentTarget as Document;
  const target = event.target as Element | null;
  const link = target?.closest?.('a[href], area[href]');
  if (!link) return;
  event.preventDefault();
  const href = (link.getAttribute('href') ?? '').trim();
  if (!href.startsWith('#')) return;
  // `#main`: what the browser would do, done here (the preview's links open nothing by themselves).
  const id = decodeURIComponent(href.slice(1));
  const place = id ? doc.getElementById(id) : doc.documentElement;
  if (!place) return;
  place.scrollIntoView();
  (place as HTMLElement).focus?.();
}

function onSubmit(event: Event) {
  const form = event.target as Element | null;
  const submitter = (event as SubmitEvent).submitter;
  const method = submitter?.getAttribute('formmethod') ?? form?.getAttribute('method') ?? '';
  // `<form method="dialog">` only closes its dialog: nothing is sent, so it may go on.
  if (method.trim().toLowerCase() === 'dialog') return;
  event.preventDefault();
}

/** Adds the guard to a preview frame's document (call it on every `load`). */
export function guardPreviewDocument(doc: Document): void {
  doc.addEventListener('click', onClick, true);
  doc.addEventListener('submit', onSubmit, true);
}

/**
 * True while the frame still shows the page it was given. A frame that
 * navigated away (it should never) can no longer be read, or is no longer
 * `about:srcdoc`: the preview then puts its page back.
 */
export function previewIsOurs(frame: HTMLIFrameElement): boolean {
  try {
    return frame.contentDocument?.URL === 'about:srcdoc';
  } catch {
    return false;
  }
}
