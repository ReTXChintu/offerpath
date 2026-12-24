import { Alert, Button } from '@offerpath/ui';
import type { CataloguePlugin } from '@offerpath/plugins';
import { useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { LearnLink, learnPaths, useLearnNavigate } from '../../context';

import { installedIds, useCatalogue, useInstall, useLearnSummary } from './data';
import { RunsBadge } from './parts';
import { useLearnDark } from './theme';

type Filter = 'all' | 'installed' | 'offline';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'installed', label: 'Installed' },
  { value: 'offline', label: 'Works offline' },
];

const stepCount = (p: CataloguePlugin) => p.lessons.reduce((n, l) => n + l.steps.length, 0);

/** Where a plugin's code runs, in plain words. */
export function whereItRuns(p: CataloguePlugin): string {
  switch (p.manifest.runtime.kind) {
    case 'wasm-sql':
    case 'wasm-js':
      return 'In the app, offline';
    case 'node':
      return 'A helper on your desktop';
    case 'remote-emulator':
      return 'Your desktop and an AWS emulator';
    default:
      return 'Nothing to run: reading only';
  }
}

export function onThePhone(p: CataloguePlugin): string {
  switch (p.manifest.phone) {
    case 'full':
      return 'Read, code and review';
    case 'read-and-predict':
      return 'Read, predict and review';
    default:
      return 'Not yet';
  }
}

/**
 * `/learn/plugins`: the plugin library. Install only what you want to learn;
 * removing a plugin keeps its progress. The list comes from the plugins'
 * manifests (the built-in catalogue; a registry comes later).
 */
export function LearnPluginsPage() {
  useLearnDark();
  const navigate = useLearnNavigate();
  const summary = useLearnSummary();
  const all = useCatalogue();
  const installed = installedIds(summary.data);
  const install = useInstall();
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState(all[0]?.manifest.id ?? '');

  const shown = all.filter((p) =>
    filter === 'installed'
      ? installed.has(p.manifest.id)
      : filter === 'offline'
        ? p.manifest.offline
        : true,
  );
  const sel = all.find((p) => p.manifest.id === selected) ?? all[0];
  const busy = (id: string) => install.isPending && install.variables?.pluginId === id;

  return (
    <div className="lp-page">
      <header className="lp-header">
        <div className="col g2">
          <LearnLink to={learnPaths.learn}>← Learn</LearnLink>
          <h1>Plugins</h1>
          <p className="t-body lp-muted" style={{ margin: 0 }}>
            Install only what you want to learn. Each plugin is hands-on: you write real code and it
            checks it.
          </p>
        </div>
        <div className="row g2 wrap" role="group" aria-label="Filter">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              className="lp-filter"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </header>

      {install.error ? (
        <Alert status="error" title="That didn't work">
          {describeError(install.error)}
        </Alert>
      ) : null}

      <div className="row g5 wrap items-start">
        <div className="lp-grid-sm" style={{ flex: '999 1 560px', minWidth: 0 }}>
          {shown.map((p) => {
            const on = installed.has(p.manifest.id);
            return (
              <article
                key={p.manifest.id}
                className={`lp-card${selected === p.manifest.id ? ' is-selected' : ''}`}
                aria-label={p.manifest.title}
              >
                <div className="row justify-between items-start g2">
                  <h2 style={{ fontSize: 17 }}>{p.manifest.title}</h2>
                  <RunsBadge offline={p.manifest.offline} kind={p.manifest.runtime.kind} />
                </div>
                <p className="t-small lp-muted" style={{ margin: 0 }}>
                  {p.manifest.summary}
                </p>
                <div className="t-caption lp-faint">
                  {p.lessons.length} lessons · {stepCount(p)} steps
                  {p.manifest.project ? ` · ends with ${p.manifest.project}` : ''}
                </div>
                <div className="row g2 items-center wrap" style={{ marginTop: 'auto' }}>
                  {on ? (
                    <>
                      <span className="t-small text-success" style={{ fontWeight: 600 }}>
                        ✓ Installed
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(learnPaths.learnPlugin(p.manifest.id))}
                      >
                        Open
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={busy(p.manifest.id)}
                        onClick={() => install.mutate({ pluginId: p.manifest.id, install: false })}
                        aria-label={`Remove ${p.manifest.title}`}
                      >
                        Remove
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={busy(p.manifest.id)}
                      onClick={() => install.mutate({ pluginId: p.manifest.id, install: true })}
                      aria-label={`Install ${p.manifest.title}`}
                    >
                      Install
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setSelected(p.manifest.id)}>
                    Details
                  </Button>
                </div>
              </article>
            );
          })}
          {!shown.length && (
            <p className="t-body lp-muted">
              {filter === 'installed' ? 'No plugins installed yet.' : 'No plugins here.'}
            </p>
          )}
        </div>

        {sel && (
          <aside
            aria-label="Plugin details"
            className="lp-card"
            style={{ flex: '1 1 320px', maxWidth: 420 }}
          >
            <div className="lp-eyebrow lp-faint">Details</div>
            <h2 style={{ fontSize: 20 }}>{sel.manifest.title}</h2>
            <p className="t-body lp-muted" style={{ margin: 0 }}>
              {sel.manifest.summary}
            </p>
            <div className="col">
              <div className="lp-row">
                <span className="lp-muted">Lessons</span>
                <span>
                  {sel.lessons.length} ({stepCount(sel)} steps)
                </span>
              </div>
              <div className="lp-row">
                <span className="lp-muted">Where your code runs</span>
                <span>{whereItRuns(sel)}</span>
              </div>
              <div className="lp-row">
                <span className="lp-muted">On the phone</span>
                <span>{onThePhone(sel)}</span>
              </div>
              {sel.manifest.project && (
                <div className="lp-row">
                  <span className="lp-muted">Mini project</span>
                  <span>{sel.manifest.project}</span>
                </div>
              )}
              <div className="lp-row">
                <span className="lp-muted">Version</span>
                <span>{sel.manifest.version}</span>
              </div>
            </div>
            <div className="col g1">
              <strong className="t-small">Every lesson has</strong>
              <span className="t-small lp-muted">
                A short idea · &quot;Say this in the interview&quot; · a task with starter code ·
                checks as you type · hints one step at a time
              </span>
            </div>
            <p className="t-caption lp-faint" style={{ margin: 0 }}>
              Removing a plugin keeps your progress. Updates keep it too.
            </p>
          </aside>
        )}
      </div>
    </div>
  );
}
