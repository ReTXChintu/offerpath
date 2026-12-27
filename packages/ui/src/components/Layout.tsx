import {
  forwardRef,
  type AnchorHTMLAttributes,
  type ComponentType,
  type ReactNode,
  type TableHTMLAttributes,
} from 'react';

import { cx } from '../cx';
import { type IconName, Icon } from './Icon';
import { Logo } from './Logo';

// ---- Table ------------------------------------------------------------------------------

export interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** Rows highlight on hover and show a pointer (they open something). */
  interactive?: boolean;
  /** Drop the bordered wrapper (inside a card that already has one). */
  bare?: boolean;
}

/** A data table. Write the thead/tbody yourself; this adds the look and the scroll box. */
export function Table({ interactive, bare, className, children, ...rest }: TableProps) {
  const table = (
    <table className={cx('table', interactive && 'interactive', className)} {...rest}>
      {children}
    </table>
  );
  return bare ? table : <div className="table-wrap">{table}</div>;
}

// ---- App shell --------------------------------------------------------------------------

/**
 * The app frame. Desktop: the side menu on the left; top bar, banner, content
 * and status bar on the right. Web: no `sidebar`, a `topbar` (TopMenu) across
 * the whole width. The Ask panel sits at the right edge (it is fixed and the
 * shell gives up its width while it is open).
 */
export function AppShell({
  sidebar,
  topbar,
  statusbar,
  banner,
  flush = false,
  children,
}: {
  sidebar?: ReactNode;
  topbar?: ReactNode;
  statusbar?: ReactNode;
  /** A strip above the content (an update, an offline notice). */
  banner?: ReactNode;
  /** The page owns the whole content area (an editor, a terminal, a live interview). */
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cx('app-shell', !sidebar && 'app-shell-top')}>
      {sidebar}
      <div className="app-main">
        {topbar}
        {banner}
        <main className={flush ? 'app-content no-pad' : 'app-content'} id="main">
          <div className="app-content-inner">{children}</div>
        </main>
        {statusbar}
      </div>
    </div>
  );
}

export function Sidebar({
  children,
  footer,
  label = 'Main',
}: {
  children: ReactNode;
  footer?: ReactNode;
  label?: string;
}) {
  return (
    <aside className="app-sidebar">
      <nav className="app-nav" aria-label={label}>
        {children}
      </nav>
      {footer ? <div className="app-sidebar-footer">{footer}</div> : null}
    </aside>
  );
}

/** The logo and product name at the top of the sidebar. */
export function SidebarBrand({ name = 'Offerpath', href }: { name?: string; href?: string }) {
  const content = (
    <>
      <Logo size={28} title={null} />
      <span className="name">{name}</span>
    </>
  );
  return href ? (
    <a className="app-brand" href={href}>
      {content}
    </a>
  ) : (
    <div className="app-brand">{content}</div>
  );
}

/** Props a router link component receives from NavItem / NavGroup. */
export type NavLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

export function NavGroup({
  label,
  href,
  link: LinkComponent,
  children,
}: {
  label: string;
  /** Makes the group's label a link (an overview page). */
  href?: string;
  link?: ComponentType<NavLinkProps>;
  children: ReactNode;
}) {
  const A = LinkComponent ?? 'a';
  return (
    <div className="app-nav-group" role="group" aria-label={label}>
      {href ? (
        <A className="app-nav-group-label" href={href}>
          {label}
          <Icon name="chevronRight" size={12} />
        </A>
      ) : (
        <div className="app-nav-group-label">{label}</div>
      )}
      <div className="app-nav">{children}</div>
    </div>
  );
}

export interface NavItemProps {
  href: string;
  icon: IconName;
  label: string;
  active?: boolean;
  /** A count or a short value on the right ("3", "72%"). */
  badge?: number | string;
  /** Gold means "needs you" (the default for counts); neutral is grey. */
  badgeTone?: 'gold' | 'neutral';
  /** Small text on the right instead of a badge ("● working"). */
  note?: ReactNode;
  /** Colours the icon (an upcoming interview's dot). */
  iconTone?: 'gold' | 'muted';
  title?: string;
  /** Render with a router's link component instead of a plain anchor. */
  link?: ComponentType<NavLinkProps>;
}

export const NavItem = forwardRef<HTMLAnchorElement, NavItemProps>(function NavItem(
  {
    href,
    icon,
    label,
    active,
    badge,
    badgeTone = 'gold',
    note,
    iconTone,
    title,
    link: LinkComponent,
  },
  ref,
) {
  const props: NavLinkProps = {
    href,
    className: cx('app-nav-item', active && 'active', iconTone && `icon-${iconTone}`),
    'aria-current': active ? 'page' : undefined,
    title,
  };
  const shown = typeof badge === 'number' && badge > 99 ? '99+' : badge;
  const children = (
    <>
      <Icon name={icon} />
      <span className="label">{label}</span>
      {badge ? (
        <span
          className={cx('nav-badge', badgeTone === 'gold' && 'nav-badge-gold')}
          aria-label={typeof badge === 'number' ? `${badge} waiting` : String(badge)}
        >
          {shown}
        </span>
      ) : note ? (
        <span className="nav-note">{note}</span>
      ) : null}
    </>
  );
  return LinkComponent ? (
    <LinkComponent {...props}>{children}</LinkComponent>
  ) : (
    <a ref={ref} {...props}>
      {children}
    </a>
  );
});

/** The desktop's top bar: where you are on the left, then search, then status at the right. */
export function TopBar({
  left,
  right,
  crumb,
}: {
  left?: ReactNode;
  right?: ReactNode;
  /** The current page's name, at the far left. */
  crumb?: ReactNode;
}) {
  return (
    <header className="app-topbar">
      {crumb ? <div className="app-crumb">{crumb}</div> : null}
      {left}
      <div className="app-topbar-right">{right}</div>
    </header>
  );
}

export interface TopMenuItem {
  key: string;
  href: string;
  label: string;
  active?: boolean;
  badge?: number;
}

/**
 * The web app's top menu (canvas "Web top menu"): the logo, the main places in
 * one row, and status and Ask at the right. Wraps on narrow windows.
 */
export function TopMenu({
  items,
  brandHref = '/',
  right,
  link: LinkComponent,
  label = 'Main',
}: {
  items: TopMenuItem[];
  brandHref?: string;
  right?: ReactNode;
  link?: ComponentType<NavLinkProps>;
  label?: string;
}) {
  const A = LinkComponent ?? 'a';
  return (
    <header className="top-menu">
      <A className="app-brand top-menu-brand" href={brandHref}>
        <Logo size={28} title={null} />
        <span className="name">Offerpath</span>
      </A>
      <nav className="top-menu-nav" aria-label={label}>
        {items.map((item) => (
          <A
            key={item.key}
            href={item.href}
            className={cx('top-menu-item', item.active && 'active')}
            aria-current={item.active ? 'page' : undefined}
          >
            {item.label}
            {item.badge ? (
              <span className="nav-badge nav-badge-gold" aria-label={`${item.badge} waiting`}>
                {item.badge > 99 ? '99+' : item.badge}
              </span>
            ) : null}
          </A>
        ))}
      </nav>
      <div className="top-menu-right">{right}</div>
    </header>
  );
}

/** The pages of the current place, under the top menu (Learn: Learn, Review, Exercises…). */
export function SubNav({
  items,
  link: LinkComponent,
  label,
}: {
  items: TopMenuItem[];
  link?: ComponentType<NavLinkProps>;
  label: string;
}) {
  const A = LinkComponent ?? 'a';
  return (
    <nav className="sub-nav" aria-label={label}>
      {items.map((item) => (
        <A
          key={item.key}
          href={item.href}
          className={cx('sub-nav-item', item.active && 'active')}
          aria-current={item.active ? 'page' : undefined}
        >
          {item.label}
          {item.badge ? (
            <span className="nav-badge nav-badge-gold" aria-label={`${item.badge} waiting`}>
              {item.badge}
            </span>
          ) : null}
        </A>
      ))}
    </nav>
  );
}

export function StatusBar({ children, label = 'Status' }: { children: ReactNode; label?: string }) {
  return (
    <footer className="app-statusbar" role="status" aria-label={label}>
      {children}
    </footer>
  );
}

/** A small rounded status label (sync state, desktop state) for the top or status bar. */
export function StatusPill({
  tone = 'neutral',
  children,
  title,
  live = false,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'error';
  children: ReactNode;
  title?: string;
  /** The dot pulses: something is running now. */
  live?: boolean;
}) {
  return (
    <span className={cx('status-pill', live && 'is-live')} title={title}>
      <span className={cx('dot dot-sm', tone !== 'neutral' && `dot-${tone}`)} aria-hidden />
      {children}
    </span>
  );
}
