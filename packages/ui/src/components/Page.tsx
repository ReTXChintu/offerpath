import type { CSSProperties, ReactNode } from 'react';

import { cx } from '../cx';
import { Icon, type IconName } from './Icon';

/**
 * A page: header (eyebrow, title, subtitle, actions) and a body that uses the
 * full width. With `side`, the body is the main column plus a side column
 * (an interview's checklist, a job's details, Today's "Next interview"),
 * which drops under the main one on narrow windows. Never a centred column
 * (CLAUDE.md: full-width layouts).
 */
export function PageLayout({
  title,
  eyebrow,
  subtitle,
  actions,
  side,
  sideWidth = 'minmax(300px, 1fr)',
  mainWidth = 'minmax(0, 1.6fr)',
  children,
  className,
}: {
  title?: ReactNode;
  eyebrow?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** The side column; omit for a single full-width column. */
  side?: ReactNode;
  /** CSS grid track sizes of the two columns. */
  sideWidth?: string;
  mainWidth?: string;
  children: ReactNode;
  className?: string;
}) {
  const style = side
    ? ({ '--page-cols': `${mainWidth} ${sideWidth}` } as CSSProperties)
    : undefined;
  return (
    <div className={cx('page-layout', className)}>
      {title || actions ? (
        <header className="page-layout-head">
          <div style={{ minWidth: 0 }}>
            {eyebrow ? <div className="page-eyebrow">{eyebrow}</div> : null}
            {title ? <h1 className="t-h1">{title}</h1> : null}
            {subtitle ? <div className="t-body page-subtitle">{subtitle}</div> : null}
          </div>
          {actions ? <div className="page-actions">{actions}</div> : null}
        </header>
      ) : null}
      <div className={cx('page-body', side ? 'has-side' : undefined)} style={style}>
        <div className="page-main">{children}</div>
        {side ? <aside className="page-side">{side}</aside> : null}
      </div>
    </div>
  );
}

/**
 * A card in a side column or on its own: an optional eyebrow (gold for
 * "needs you"), a title, an action, then content.
 */
export function SidePanel({
  title,
  eyebrow,
  eyebrowTone = 'muted',
  action,
  tone = 'default',
  children,
  className,
  labelledBy,
}: {
  title?: ReactNode;
  eyebrow?: ReactNode;
  eyebrowTone?: 'muted' | 'needs-you';
  action?: ReactNode;
  /** `focus` outlines it in blue (the thing to do next); `dashed` for a not-here state. */
  tone?: 'default' | 'focus' | 'dashed';
  children?: ReactNode;
  className?: string;
  labelledBy?: string;
}) {
  return (
    <section
      className={cx('side-panel', tone !== 'default' && `side-panel-${tone}`, className)}
      aria-labelledby={labelledBy}
    >
      {eyebrow || title || action ? (
        <div className="side-panel-head">
          <div style={{ minWidth: 0 }}>
            {eyebrow ? (
              <div className={cx('t-eyebrow', eyebrowTone === 'needs-you' && 'text-needs-you')}>
                {eyebrow}
              </div>
            ) : null}
            {title ? (
              <h2 className="side-panel-title" id={labelledBy}>
                {title}
              </h2>
            ) : null}
          </div>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export type SurfaceNoticeKind = 'desktop' | 'https' | 'offline';

const NOTICE: Record<SurfaceNoticeKind, { icon: IconName; title: string; body: string }> = {
  desktop: {
    icon: 'monitor',
    title: 'Open in the desktop app',
    body: 'This runs on your Windows desktop, with your own Claude and Chrome. The web can see it, not run it.',
  },
  https: {
    icon: 'lock',
    title: 'Needs HTTPS',
    body: 'Browsers allow the microphone and camera only on HTTPS pages. It works here once the HTTPS address is ready; use the desktop app until then.',
  },
  offline: {
    icon: 'cloudOff',
    title: 'Waits for your desktop',
    body: 'Your desktop is offline. This runs when it is back.',
  },
};

/**
 * Says plainly that a feature does not run on this surface and where it does:
 * "Open in the desktop app", "Needs HTTPS" or "Waits for your desktop". A
 * dashed card, with the action that does work here (a typed mock, a link).
 */
export function SurfaceNotice({
  kind,
  title,
  children,
  actions,
  compact = false,
}: {
  kind: SurfaceNoticeKind;
  /** Overrides the default title, e.g. "Voice mock: not on the web yet". */
  title?: ReactNode;
  /** Overrides the default explanation. */
  children?: ReactNode;
  actions?: ReactNode;
  /** A one-line pill instead of a card (in a list row, beside a button). */
  compact?: boolean;
}) {
  const n = NOTICE[kind];
  if (compact) {
    return (
      <span className={`surface-pill surface-pill-${kind}`}>
        <Icon name={n.icon} size={13} />
        {title ??
          (kind === 'desktop'
            ? 'Desktop only'
            : kind === 'https'
              ? 'Needs HTTPS'
              : 'Waits for desktop')}
      </span>
    );
  }
  return (
    <section className={`surface-notice surface-notice-${kind}`} role="note">
      <div className="surface-notice-head">
        <Icon name={n.icon} size={17} />
        <strong>{title ?? n.title}</strong>
      </div>
      <div className="t-small surface-notice-body">{children ?? n.body}</div>
      {actions ? <div className="surface-notice-actions">{actions}</div> : null}
    </section>
  );
}

/**
 * The strip under the web app's top menu while the desktop is away: what
 * still works here, what waits, and a link to what is waiting.
 */
export function OfflineStrip({
  title,
  children,
  action,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="offline-strip" role="status">
      <Icon name="monitor" size={18} />
      <span className="offline-strip-text">
        <strong>{title}</strong> {children ? <span className="text-body">{children}</span> : null}
      </span>
      {action}
    </div>
  );
}
