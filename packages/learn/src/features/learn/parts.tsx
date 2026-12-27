import type { CheckRun, RunOutput } from '@offerpath/playgrounds';
import type { ReactNode } from 'react';

import { InlineMarkdown, Markdown } from '../../components/Markdown';

/** Markdown with pipe tables (the SQL lessons use them), on top of the shared renderer. */
export function LessonMarkdown({ content }: { content: string }) {
  const parts: ReactNode[] = [];
  const lines = content.split('\n');
  let prose: string[] = [];
  let table: string[] = [];
  let inFence = false;
  const flushProse = () => {
    if (prose.join('').trim())
      parts.push(<Markdown key={parts.length} content={prose.join('\n')} />);
    prose = [];
  };
  const flushTable = () => {
    if (table.length) parts.push(<MdTable key={parts.length} lines={table} />);
    table = [];
  };
  for (const line of lines) {
    if (line.trim().startsWith('```')) inFence = !inFence;
    if (!inFence && /^\s*\|.*\|\s*$/.test(line)) {
      flushProse();
      table.push(line);
    } else {
      flushTable();
      prose.push(line);
    }
  }
  flushTable();
  flushProse();
  return <div className="col g3">{parts}</div>;
}

function MdTable({ lines }: { lines: string[] }) {
  const cells = (l: string) =>
    l
      .trim()
      .replace(/^\||\|$/g, '')
      .split('|')
      .map((c) => c.trim());
  const [head, ...rest] = lines;
  const body = rest.filter((l) => !/^\s*\|?\s*:?-{2,}/.test(l));
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="lp-md-table">
        <thead>
          <tr>
            {cells(head ?? '').map((c, i) => (
              <th key={i}>
                <InlineMarkdown content={c} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((l, i) => (
            <tr key={i}>
              {cells(l).map((c, j) => (
                <td key={j}>
                  <InlineMarkdown content={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A progress ring (today's goal). */
export function GoalRing({ minutes, goal }: { minutes: number; goal: number }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  const done = Math.min(1, goal ? minutes / goal : 0);
  return (
    <svg
      width="40"
      height="40"
      viewBox="0 0 40 40"
      role="img"
      aria-label={`${minutes} of ${goal} minutes done today`}
    >
      <circle cx="20" cy="20" r={r} fill="none" stroke="var(--border)" strokeWidth="5" />
      <circle
        cx="20"
        cy="20"
        r={r}
        fill="none"
        stroke={done >= 1 ? 'var(--success)' : 'var(--primary)'}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${(done * c).toFixed(1)} ${c.toFixed(1)}`}
        transform="rotate(-90 20 20)"
      />
    </svg>
  );
}

export function Bar({ percent, done }: { percent: number; done?: boolean }) {
  return (
    <div className={`lp-bar${done ? ' is-done' : ''}`} role="presentation">
      <div style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}

/** "Works offline" or what else the plugin needs to run. */
export function RunsBadge({ offline, kind }: { offline: boolean; kind: string }) {
  if (offline) return <span className="lp-badge-offline">Works offline</span>;
  return (
    <span className="lp-badge-helper">
      {kind === 'remote-emulator' ? 'Desktop + AWS emulator' : 'Desktop helper'}
    </span>
  );
}

/**
 * Where a Node plugin's checks would be, on the web: its code runs only in the
 * desktop app's helper, so the lesson is there to read.
 */
export function NodeRunNote() {
  return (
    <div className="lp-checks" role="note" aria-label="Checks">
      <strong style={{ fontSize: 14 }}>Open in the desktop app to run code</strong>
      <p className="t-small lp-muted" style={{ margin: 0 }}>
        This plugin runs real Node.js (Express, Vitest, Prisma…) in a helper on your computer. Read
        the lesson and try the code here; the Offerpath desktop app checks it.
      </p>
    </div>
  );
}

export function ChecksPanel({
  run,
  running,
  status,
}: {
  run: CheckRun | null;
  running: boolean;
  status: string | null;
}) {
  return (
    <div className="lp-checks" role="status" aria-live="polite" aria-label="Checks">
      <div className="row justify-between g2">
        <strong style={{ fontSize: 14 }}>Checks</strong>
        <span className="t-caption lp-faint">
          {running
            ? (status ?? 'Checking…')
            : run
              ? `Checked as you typed · ${(run.ms / 1000).toFixed(1)} s`
              : (status ?? 'They run by themselves when you stop typing.')}
        </span>
      </div>
      {run?.checks.map((c) => (
        <div
          key={c.id}
          className={`lp-check ${c.ok ? 'is-ok' : c.stretch ? 'is-stretch' : 'is-bad'}`}
          data-ok={c.ok}
        >
          <span className="lp-check-mark" aria-hidden>
            {c.ok ? '✓' : c.stretch ? '○' : '✗'}
          </span>
          <span>
            {/* A stretch check is the harder goal (silver on a step with medals); it doesn't block the pass. */}
            {c.stretch && <span className="lp-check-goal">Stretch goal · </span>}
            <span>{c.label}</span>
            {c.ok && c.ms !== undefined && (
              <span className="lp-check-detail"> · {(c.ms / 1000).toFixed(2)} s</span>
            )}
            {!c.ok && (c.expected !== undefined || c.got !== undefined) && (
              <span className="lp-check-detail">
                {' · '}
                {c.expected !== undefined && `expected ${c.expected}`}
                {c.expected !== undefined && c.got !== undefined && ', '}
                {c.got !== undefined && `got ${c.got}`}
              </span>
            )}
            {!c.ok && c.message && (
              <span className="lp-check-detail" style={{ display: 'block' }}>
                {c.message}
              </span>
            )}
            {c.ok && c.info && (
              <span className="lp-check-detail" style={{ display: 'block' }}>
                {c.info}
              </span>
            )}
          </span>
        </div>
      ))}
      {run?.passed && (
        <div className="t-small text-success" style={{ fontWeight: 600 }}>
          {run.checks.some((c) => c.stretch && !c.ok)
            ? 'It works. The stretch goal is still open.'
            : 'All checks pass.'}
        </div>
      )}
    </div>
  );
}

export function OutputPanel({ output }: { output: RunOutput[] }) {
  if (!output.length) return null;
  return (
    <div className="col g2" aria-label="What your code returned">
      {output.map((o, i) => (
        <div key={i} className="lp-output">
          {o.type === 'table' && (
            <>
              <table>
                <thead>
                  <tr>
                    {o.fields.map((f, j) => (
                      <th key={j}>{f}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {o.rows.map((r, j) => (
                    <tr key={j}>
                      {r.map((v, k) => (
                        <td key={k} className={v === null ? 'lp-faint' : undefined}>
                          {v === null ? 'NULL' : v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {o.total > o.rows.length && (
                <div className="t-caption lp-faint" style={{ padding: '8px 12px' }}>
                  Showing {o.rows.length} of {o.total} rows.
                </div>
              )}
            </>
          )}
          {o.type === 'json' && (
            <>
              <div className="t-caption lp-faint" style={{ padding: '8px 14px 0' }}>
                {o.title}
                {o.status !== undefined ? ` · HTTP ${o.status}` : ''}
              </div>
              <pre>{JSON.stringify(o.value, null, 2)}</pre>
            </>
          )}
          {o.type === 'text' && (
            <pre
              className={
                o.tone === 'error' ? 'text-error' : o.tone === 'ok' ? 'text-success' : 'lp-muted'
              }
            >
              {o.text}
            </pre>
          )}
          {o.type === 'logs' && <pre className="lp-muted">{o.lines.join('\n')}</pre>}
        </div>
      ))}
    </div>
  );
}
