import type { InstallProgress, NodeHelperStatus, RegistryPlugin } from '@offerpath/playgrounds';
import type { CataloguePlugin } from '@offerpath/plugins';
import { Alert, Button } from '@offerpath/ui';
import { useState } from 'react';

import { describeError } from '../../components/AiOffline';
import { LearnLink, learnPaths, useLearnNavigate, useSurface } from '../../context';

import {
  installedIds,
  isRequiredPlugin,
  needsUpdate,
  useCatalogue,
  useLearnSummary,
  useNodeStatus,
  usePluginActions,
  useRegistry,
} from './data';
import { RunsBadge } from './parts';
import { useLearnDark } from './theme';
import { useHelps } from './tracks';

type Filter = 'all' | 'installed' | 'offline';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'installed', label: 'Installed' },
  { value: 'offline', label: 'Works offline' },
];

/** The Windows build's sizes stand in on the web (the desktop app is Windows first). */
const WEB_PLATFORM = 'win32-x64';

const stepCount = (p: CataloguePlugin) => p.lessons.reduce((n, l) => n + l.steps.length, 0);

/** Bytes as "6.9 MB". */
export function megabytes(bytes: number): string {
  const mb = bytes / 1_000_000;
  return `${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

/** Where a plugin's code runs, in plain words. */
export function whereItRuns(p: { manifest: CataloguePlugin['manifest'] }): string {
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

export function onThePhone(p: { manifest: CataloguePlugin['manifest'] }): string {
  switch (p.manifest.phone) {
    case 'full':
      return 'Read, code and review';
    case 'read-and-predict':
      return 'Read, predict and review';
    default:
      return 'Not yet';
  }
}

/** "Download 6.9 MB · 22 MB on disk" for a Node plugin's pack on this platform. */
export function packSizes(plugin: RegistryPlugin, platform: string): string | null {
  const build = plugin.pack?.builds[platform];
  if (!build) return null;
  return `Download ${megabytes(build.size)} · ${megabytes(build.installedSize)} on disk`;
}

function progressText(p: InstallProgress): string {
  const of = p.total ? ` ${megabytes(p.done)} of ${megabytes(p.total)}` : '';
  switch (p.stage) {
    case 'node':
      return `Getting Node for the desktop helper…${of}`;
    case 'download':
      return `Downloading the plugin's packages…${of}`;
    case 'unpack':
      return 'Unpacking…';
    case 'files':
      return 'Installing the lessons…';
    default:
      return 'Done';
  }
}

/**
 * `/learn/plugins`: the plugin library. Install only what you want to learn;
 * removing a plugin keeps its progress, and so does an update. The list
 * comes from the registry (the server's catalogue: versions, packs, sizes),
 * or from the built-in catalogue when the server has none. Node plugins
 * (REST, Testing, ORM) install a dependency pack on the desktop and run
 * there; on the web their lessons are for reading.
 */
export function LearnPluginsPage() {
  useLearnDark();
  const navigate = useLearnNavigate();
  const surface = useSurface();
  const summary = useLearnSummary();
  const registry = useRegistry();
  const outlines = useCatalogue();
  const node = useNodeStatus();
  const local: NodeHelperStatus | null = node.data ?? null;
  const installed = installedIds(summary.data);
  const actions = usePluginActions();
  const [filter, setFilter] = useState<Filter>('all');
  const helps = useHelps();
  const all = registry.data.plugins;
  const [selected, setSelected] = useState(all[0]?.manifest.id ?? '');
  const platform = local?.platform ?? WEB_PLATFORM;
  const desktop = !!local;

  const outline = (id: string) => outlines.find((p) => p.manifest.id === id);
  const shown = all.filter((p) =>
    filter === 'installed'
      ? installed.has(p.manifest.id)
      : filter === 'offline'
        ? p.manifest.offline
        : true,
  );
  const sel = all.find((p) => p.manifest.id === selected) ?? all[0];
  const busy = (id: string) => actions.isPending && actions.variables?.plugin.manifest.id === id;
  const act = (plugin: RegistryPlugin, install: boolean) =>
    actions.mutate({ plugin, install, platform: local?.platform });

  // The upcoming interviews whose Learn tracks use one of the plugin's lessons.
  const forInterviews = (pluginId: string) => [
    ...new Set(
      [...helps.entries()]
        .filter(([key]) => key.startsWith(`${pluginId}/`))
        .flatMap(([, list]) => list.map((h) => h.label)),
    ),
  ];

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

      {actions.error ? (
        <Alert status="error" title="That didn't work">
          {describeError(actions.error)}
        </Alert>
      ) : null}

      <div className="row g5 wrap items-start">
        <div className="lp-grid-sm" style={{ flex: '999 1 560px', minWidth: 0 }}>
          {shown.map((p) => {
            const id = p.manifest.id;
            const on = installed.has(id);
            const isNode = p.manifest.runtime.kind === 'node';
            const here = local?.plugins.find((l) => l.pluginId === id);
            const o = outline(id);
            const sizes = isNode ? packSizes(p, platform) : null;
            const build = p.pack?.builds[platform];
            const unpublished = isNode && desktop && build?.available === false;
            const update =
              on &&
              needsUpdate(
                p,
                summary.data?.installed?.find((i) => i.pluginId === id),
                isNode ? local : null,
              );
            const progress = actions.progress?.pluginId === id ? actions.progress.p : null;
            return (
              <article
                key={id}
                className={`lp-card${selected === id ? ' is-selected' : ''}`}
                aria-label={p.manifest.title}
              >
                <div className="row justify-between items-start g2">
                  <h2 style={{ fontSize: 17 }}>{p.manifest.title}</h2>
                  <RunsBadge offline={p.manifest.offline} kind={p.manifest.runtime.kind} />
                </div>
                <p className="t-small lp-muted" style={{ margin: 0 }}>
                  {p.manifest.summary}
                </p>
                {forInterviews(id).length ? (
                  <span className="lp-helps" style={{ marginLeft: 0 }}>
                    Helps: {forInterviews(id).join(', ')}
                  </span>
                ) : null}
                <div className="t-caption lp-faint">
                  {o
                    ? `${o.lessons.length} lessons · ${stepCount(o)} steps`
                    : `v${p.manifest.version}`}
                  {p.manifest.project ? ` · ends with ${p.manifest.project}` : ''}
                </div>
                {sizes && (
                  <div className="t-caption lp-faint" data-testid="pack-size">
                    {sizes}
                    {desktop ? '' : ' (Windows)'}
                    {desktop && !local?.nodeInstalled && local?.nodeDownloadSize
                      ? ` · plus Node once, ${megabytes(local.nodeDownloadSize)}`
                      : ''}
                  </div>
                )}
                {isNode && surface === 'web' && (
                  <div className="t-caption lp-muted">
                    Runs code in the desktop app. Here you can read its lessons.
                  </div>
                )}
                {progress && (
                  <div className="t-caption" role="status">
                    {progressText(progress)}
                  </div>
                )}
                {unpublished && (
                  <div className="t-caption lp-muted">
                    Its packages aren&apos;t on the server yet.
                  </div>
                )}
                <div className="row g2 items-center wrap" style={{ marginTop: 'auto' }}>
                  {on ? (
                    <>
                      <span className="t-small text-success" style={{ fontWeight: 600 }}>
                        ✓ Installed
                      </span>
                      {isNode && desktop && !here && !busy(id) && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={unpublished}
                          onClick={() => act(p, true)}
                          aria-label={`Install ${p.manifest.title} on this computer`}
                        >
                          Install on this computer
                        </Button>
                      )}
                      {update && (
                        <Button
                          size="sm"
                          variant="primary"
                          loading={busy(id)}
                          disabled={unpublished}
                          onClick={() => act(p, true)}
                          aria-label={`Update ${p.manifest.title}`}
                        >
                          Update to {p.manifest.version}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => navigate(learnPaths.learnPlugin(id))}
                      >
                        Open
                      </Button>
                      {isRequiredPlugin(id) ? (
                        <span className="t-caption lp-faint">Part of Today</span>
                      ) : (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busy(id) && !update}
                          onClick={() => act(p, false)}
                          aria-label={`Remove ${p.manifest.title}`}
                        >
                          Remove
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={busy(id)}
                      disabled={unpublished}
                      onClick={() => act(p, true)}
                      aria-label={`Install ${p.manifest.title}`}
                    >
                      Install
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setSelected(id)}>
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
              {outline(sel.manifest.id) && (
                <div className="lp-row">
                  <span className="lp-muted">Lessons</span>
                  <span>
                    {outline(sel.manifest.id)!.lessons.length} (
                    {stepCount(outline(sel.manifest.id)!)} steps)
                  </span>
                </div>
              )}
              <div className="lp-row">
                <span className="lp-muted">Where your code runs</span>
                <span>{whereItRuns(sel)}</span>
              </div>
              {packSizes(sel, platform) && (
                <div className="lp-row">
                  <span className="lp-muted">Size{desktop ? '' : ' (Windows)'}</span>
                  <span>{packSizes(sel, platform)}</span>
                </div>
              )}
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
                checks{' '}
                {sel.manifest.runtime.kind === 'node' ? 'when you press Check' : 'as you type'} ·
                hints one step at a time
              </span>
            </div>
            {sel.manifest.runtime.kind === 'node' && (
              <p className="t-caption lp-faint" style={{ margin: 0 }}>
                The desktop app runs its checks in a helper on your computer, with a time limit and
                a memory cap. It downloads Node and the plugin&apos;s packages once.
              </p>
            )}
            <p className="t-caption lp-faint" style={{ margin: 0 }}>
              Removing a plugin keeps your progress. Updates keep it too.
            </p>
          </aside>
        )}
      </div>
    </div>
  );
}
