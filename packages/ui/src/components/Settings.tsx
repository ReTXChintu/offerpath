import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { cx } from '../cx';
import { Icon } from './Icon';
import { SurfaceNotice } from './Page';

export interface SettingsSectionDef {
  /** The anchor id; also what `initialSection` names (e.g. "ai"). */
  id: string;
  title: string;
  /** One line under the title. */
  description?: ReactNode;
  /** Extra words "Find a setting" matches, e.g. "daily cap threshold". */
  keywords?: string;
  /** Marks a section that only one surface can change. */
  desktopOnly?: boolean;
  /** Half width (two sit side by side); sections are full width by default. */
  half?: boolean;
  /** Older ids that should open this section (old `?tab=` links). */
  aliases?: string[];
  content: ReactNode;
}

function matches(section: SettingsSectionDef, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const description = typeof section.description === 'string' ? section.description : '';
  const hay =
    `${section.title} ${section.id} ${description} ${section.keywords ?? ''} ${section.desktopOnly ? 'desktop only' : ''}`.toLowerCase();
  return q.split(/\s+/).every((word) => hay.includes(word));
}

/** "Desktop only": shown on a section only the desktop app can change. */
export function DesktopOnlyBadge() {
  return (
    <span className="surface-pill surface-pill-desktop">
      <Icon name="monitor" size={13} />
      Desktop only
    </span>
  );
}

/**
 * Settings as one page: a "Find a setting" box and the section list on the
 * left, every section on the right (no tabs). The search hides sections that
 * don't match; a click in the list scrolls to the section.
 */
export function SettingsLayout({
  sections,
  initialSection,
  title = 'Settings',
  actions,
  notice,
}: {
  sections: SettingsSectionDef[];
  /** Opens scrolled to this section (an id or an alias). */
  initialSection?: string | null;
  title?: ReactNode;
  /** E.g. "Save settings", at the top right. */
  actions?: ReactNode;
  /** A strip above the sections (a save error). */
  notice?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const resolve = (id: string | null | undefined) =>
    id ? sections.find((s) => s.id === id || s.aliases?.includes(id))?.id : undefined;
  const [current, setCurrent] = useState<string | undefined>(
    () => resolve(initialSection) ?? sections[0]?.id,
  );
  const shown = useMemo(() => sections.filter((s) => matches(s, query)), [sections, query]);

  const scrollTo = (id: string) => {
    setCurrent(id);
    const el = document.getElementById(`settings-${id}`);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const id = resolve(initialSection);
    if (!id) return;
    const el = document.getElementById(`settings-${id}`);
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
    // Only on the first render: later changes to the list keep the user's place.
  }, []);

  return (
    <div className="settings-layout">
      <nav className="settings-nav" aria-label="Settings sections">
        <label className="settings-search">
          <span className="t-caption">Find a setting</span>
          <span className="settings-search-box">
            <Icon name="search" size={15} />
            <input
              type="search"
              value={query}
              placeholder="e.g. daily cap"
              onChange={(e) => setQuery(e.target.value)}
            />
          </span>
        </label>
        {shown.map((s) => (
          <a
            key={s.id}
            href={`#settings-${s.id}`}
            className={cx('settings-nav-item', current === s.id && 'is-current')}
            aria-current={current === s.id ? 'true' : undefined}
            onClick={(e) => {
              e.preventDefault();
              scrollTo(s.id);
            }}
          >
            <span className="flex-1">{s.title}</span>
            {s.desktopOnly ? <Icon name="monitor" size={13} label="Desktop only" /> : null}
          </a>
        ))}
      </nav>
      <div className="settings-main">
        <header className="settings-head">
          <h1 className="t-h1">{title}</h1>
          {actions ? <div className="page-actions">{actions}</div> : null}
        </header>
        {notice}
        {shown.length === 0 ? (
          <div className="settings-empty t-body" role="status">
            No setting matches “{query.trim()}”.
          </div>
        ) : null}
        <div className="settings-grid">
          {shown.map((s) => (
            <section
              key={s.id}
              id={`settings-${s.id}`}
              className={cx(
                'settings-section',
                s.half && 'is-half',
                s.desktopOnly && 'is-desktop-only',
              )}
              aria-labelledby={`settings-${s.id}-h`}
            >
              <div className="settings-section-head">
                <div style={{ minWidth: 0 }}>
                  <h2 id={`settings-${s.id}-h`} className="settings-section-title">
                    {s.title}
                  </h2>
                  {s.description ? <div className="t-small mt1">{s.description}</div> : null}
                </div>
                {s.desktopOnly ? <DesktopOnlyBadge /> : null}
              </div>
              {s.content}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A desktop-only section's body on the web or the phone: says where to change it. */
export function DesktopOnlySettingNotice({ children }: { children?: ReactNode }) {
  return (
    <SurfaceNotice kind="desktop" title="Change this in the desktop app">
      {children ??
        'Only the desktop app can change these settings: it runs the hunt, with your own Claude and Chrome.'}
    </SurfaceNotice>
  );
}
