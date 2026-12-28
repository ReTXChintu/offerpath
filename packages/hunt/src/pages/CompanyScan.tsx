import {
  Alert,
  Button,
  Checkbox,
  Chips,
  Field,
  Icon,
  EmptyState,
  Input,
  PageLayout,
  SegmentedControl,
  SidePanel,
  StatusBadge,
  TagInput,
  Textarea,
  toast,
  type Tone,
} from '@offerpath/ui';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';

import { useHuntClient, useHuntNavigator } from '../client';
import { ErrorBanner, Loading } from '../components/common';
import { MatchCell } from '../components/MatchCell';
import { formatDate, formatDateTime } from '../logic';
import {
  useChooseScanJobs,
  useCompanyScan,
  useCompanyScans,
  useDeleteCompanyScan,
  useMakeReferralPack,
  useOpenPath,
  useOpenUrl,
  useSaveReferralNote,
  useStartCompanyScan,
} from '../queries';
import type {
  CareersSystem,
  CompanyScan,
  RequirementCheck,
  ScanStatus,
  ScannedJob,
} from '../types';

/**
 * Company scan (docs/company-scan.md): paste a company's careers link, see
 * every role that fits with an honest, requirement-by-requirement match,
 * pick the ones a friend there could refer you for, and get a referral
 * pack. It never applies to anything.
 */

export const SYSTEM_LABELS: Record<CareersSystem, string> = {
  ORACLE: 'Oracle Recruiting Cloud',
  WORKDAY: 'Workday',
  GREENHOUSE: 'Greenhouse',
  LEVER: 'Lever',
  SMART_RECRUITERS: 'SmartRecruiters',
  SUCCESS_FACTORS: 'SAP SuccessFactors (read in Chrome)',
  ICIMS: 'iCIMS (read in Chrome)',
  OTHER: 'Careers page (read in Chrome)',
};

const STATUS: Record<ScanStatus, { label: string; tone: Tone }> = {
  RUNNING: { label: 'Scanning', tone: 'info' },
  SCORED: { label: 'Scored', tone: 'success' },
  PACKING: { label: 'Making the pack', tone: 'info' },
  READY: { label: 'Pack ready', tone: 'accent' },
  FAILED: { label: 'Failed', tone: 'danger' },
};

const REQUIREMENT: Record<
  RequirementCheck['status'],
  { label: string; mark: string; className: string }
> = {
  MET: { label: 'Met', mark: '✓', className: 'text-success' },
  PARTLY: { label: 'Partly', mark: '~', className: 'text-warning' },
  NOT_MET: { label: 'Not met', mark: '✗', className: 'text-error' },
};

/** Two columns that drop to one below 1100 px (the page layout's own grid). */
const columns = (cols: string) => ({ '--page-cols': cols }) as CSSProperties;

/** A card inside a panel: the canvas's job card (surface-2, 14 px radius). */
const CARD: CSSProperties = {
  background: 'var(--surface-2)',
  border: '1px solid var(--border)',
  borderRadius: 14,
};

export function CompanyScanPage({
  scanId,
  onOpenPlugin,
}: {
  /** The scan to show; none shows the form and the list. */
  scanId?: string;
  /** Open a Learn plugin (`/learn/<id>`); hosts without Learn leave it out. */
  onOpenPlugin?: (pluginId: string) => void;
}) {
  const scans = useCompanyScans();
  const nav = useHuntNavigator();
  const list = scans.data ?? [];

  return (
    <PageLayout
      eyebrow="Hunt"
      title="Company scan"
      subtitle="Paste a company's careers link. Offerpath finds the roles that fit you, scores each one honestly against your profile, and prepares a referral pack for a friend who works there. It never applies to anything."
      actions={
        scanId ? (
          <Button variant="subtle" icon="plus" onClick={() => nav.navigate({ to: 'company-scan' })}>
            New scan
          </Button>
        ) : undefined
      }
    >
      <ErrorBanner error={scans.error} onRetry={() => void scans.refetch()} />
      <div className="page-body has-side" style={columns('minmax(220px, 1fr) minmax(0, 4fr)')}>
        <div className="page-side">
          <SidePanel eyebrow="Your scans" title={`${list.length} scanned`}>
            {list.length === 0 ? (
              <p className="t-caption" style={{ margin: 0 }}>
                No scans yet.
              </p>
            ) : (
              <ul className="col g2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {list.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className="col g1 p3"
                      aria-current={s.id === scanId ? 'page' : undefined}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        background: s.id === scanId ? 'var(--primary-subtle)' : 'var(--surface-2)',
                        border: `1px solid ${s.id === scanId ? 'var(--primary-border)' : 'var(--border)'}`,
                        borderRadius: 12,
                        cursor: 'pointer',
                        color: 'inherit',
                        font: 'inherit',
                      }}
                      onClick={() => nav.navigate({ to: 'company-scan', scanId: s.id })}
                    >
                      <span className="row g2 items-center justify-between">
                        <span className="cell-title">{s.company || 'Company'}</span>
                        <StatusBadge
                          size="sm"
                          label={STATUS[s.status].label}
                          tone={STATUS[s.status].tone}
                        />
                      </span>
                      <span className="t-caption">
                        {fitCount(s)} fit · {formatDate(s.createdAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </SidePanel>
        </div>
        <div className="page-main">
          {scanId ? <ScanDetail id={scanId} onOpenPlugin={onOpenPlugin} /> : <NewScan />}
        </div>
      </div>
    </PageLayout>
  );
}

function fitCount(s: CompanyScan): number {
  return s.jobs.filter((j) => j.verdict === 'FIT').length;
}

// ---- a new scan ---------------------------------------------------------------------------

function NewScan() {
  const start = useStartCompanyScan();
  const [url, setUrl] = useState('');
  const [company, setCompany] = useState('');
  const [locations, setLocations] = useState<string[]>([]);
  const [keywords, setKeywords] = useState<string[]>([]);
  const valid = /^(https?:\/\/)?[^\s/]+\.[^\s]+/i.test(url.trim());
  const submit = () =>
    start.mutate(
      { url: url.trim(), company: company.trim(), locations, keywords },
      { onSuccess: () => setUrl('') },
    );

  return (
    <SidePanel eyebrow="New scan" title="Scan a company" tone="focus">
      <ErrorBanner error={start.error} title="Couldn't start the scan" />
      <div className="col g4">
        <Field
          label="Careers page link"
          hint="For example https://careers.honeywell.com/en/sites/Honeywell. Works best with Oracle, Workday, Greenhouse, Lever and SmartRecruiters sites; others are read in Chrome."
          error={url.trim() && !valid ? 'Paste a full link to the careers page.' : undefined}
        >
          <Input
            autoFocus
            placeholder="https://careers.company.com/…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && valid) submit();
            }}
          />
        </Field>
        <div className="grid grid-3 g4">
          <Field label="Company name" hint="Leave empty to take it from the link.">
            <Input value={company} onChange={(e) => setCompany(e.target.value)} />
          </Field>
          <Field
            label="Places"
            hint="Empty: your preferred cities, Bengaluru first, then the rest of your country."
          >
            <TagInput
              aria-label="Places"
              value={locations}
              onChange={setLocations}
              placeholder="Bengaluru, Pune, Remote…"
            />
          </Field>
          <Field
            label="Keywords"
            hint="Optional. Each is searched on its own; empty lists every job."
          >
            <TagInput
              aria-label="Keywords"
              value={keywords}
              onChange={setKeywords}
              placeholder="software, .NET, full stack…"
            />
          </Field>
        </div>
        <div className="row g3 items-center">
          <Button
            variant="primary"
            icon="search"
            onClick={submit}
            loading={start.isPending}
            disabled={!valid}
          >
            Scan
          </Button>
          <span className="t-caption">
            Reads only the site&apos;s public job search, a few pages at a time. Sends nothing about
            you.
          </span>
        </div>
      </div>
    </SidePanel>
  );
}

// ---- one scan -----------------------------------------------------------------------------

function ScanDetail({
  id,
  onOpenPlugin,
}: {
  id: string;
  onOpenPlugin?: (pluginId: string) => void;
}) {
  const scan = useCompanyScan(id);
  const choose = useChooseScanJobs();
  const remove = useDeleteCompanyScan();
  const openUrl = useOpenUrl();
  const nav = useHuntNavigator();
  const desktop = Boolean(useHuntClient().pickFiles);
  const [picked, setPicked] = useState<string[] | null>(null);
  const s = scan.data;

  // Start from what was saved whenever another scan opens.
  useEffect(() => setPicked(null), [id]);

  const groups = useMemo(() => {
    const jobs = s?.jobs ?? [];
    return {
      fit: jobs.filter((j) => j.verdict === 'FIT'),
      notAFit: jobs.filter((j) => j.verdict === 'NOT_A_FIT'),
      unscored: jobs.filter((j) => j.verdict === 'UNSCORED'),
    };
  }, [s]);

  if (scan.isLoading) return <Loading label="Loading the scan" />;
  if (!s) return <ErrorBanner error={scan.error} onRetry={() => void scan.refetch()} />;

  const chosen = picked ?? s.chosenIds;
  const changed = picked !== null && picked.join('|') !== s.chosenIds.join('|');
  const toggle = (jobId: string, on: boolean) =>
    setPicked(on ? [...chosen, jobId] : chosen.filter((x) => x !== jobId));
  const saveChoice = () =>
    choose.mutate({ id: s.id, jobIds: chosen }, { onSuccess: () => setPicked(null) });
  const busy = s.status === 'RUNNING' || s.status === 'PACKING';

  return (
    <div className="page-body has-side" style={columns('minmax(0, 1.7fr) minmax(320px, 1fr)')}>
      <div className="page-main">
        <SidePanel
          eyebrow={SYSTEM_LABELS[s.system]}
          title={
            <span className="row g2 items-center">
              {s.company || 'Company'}
              <StatusBadge label={STATUS[s.status].label} tone={STATUS[s.status].tone} />
            </span>
          }
          action={
            <div className="row g2">
              <Button
                size="xs"
                variant="ghost"
                icon="externalLink"
                onClick={() => openUrl.mutate(s.url)}
              >
                Careers site
              </Button>
              {desktop ? (
                <Button
                  size="xs"
                  variant="ghost"
                  icon="trash"
                  disabled={busy}
                  onClick={() =>
                    remove.mutate(s.id, { onSuccess: () => nav.navigate({ to: 'company-scan' }) })
                  }
                >
                  Delete
                </Button>
              ) : null}
            </div>
          }
        >
          <div className="grid grid-halves g4">
            <Metric label="Careers system" value={SYSTEM_LABELS[s.system]} />
            <Metric label="Jobs listed" value={String(s.jobsFound)} />
            <Metric label="Fit you" value={String(groups.fit.length)} />
            <Metric
              label="Left out"
              value={`${groups.notAFit.length} not a fit · ${s.outsideLocations} elsewhere`}
            />
          </div>
          <p className="t-caption mt3">
            Places: {s.filters.locations.join(', ') || 'anywhere'}
            {s.filters.keywords.length
              ? ` · Keywords: ${s.filters.keywords.join(', ')}`
              : ''} · {formatDateTime(s.createdAt)}
          </p>
          {s.status === 'RUNNING' ? (
            <div className="mt3">
              <Alert status="info" title="Scanning">
                Listing, reading and scoring the jobs. Results appear here as they are scored.
              </Alert>
            </div>
          ) : null}
          {s.error ? (
            <div className="mt3">
              <Alert status="error" title="The scan stopped">
                {s.error}
              </Alert>
            </div>
          ) : null}
        </SidePanel>

        <SidePanel
          eyebrow="Fit you"
          title={`Roles that fit (${groups.fit.length})`}
          action={
            changed ? (
              <Button size="xs" variant="primary" onClick={saveChoice} loading={choose.isPending}>
                Save my choice ({chosen.length})
              </Button>
            ) : undefined
          }
        >
          <ErrorBanner error={choose.error} title="Couldn't save your choice" />
          {groups.fit.length === 0 ? (
            <EmptyState
              icon="search"
              title={busy ? 'Nothing scored yet' : 'No role fits yet'}
              description={
                busy
                  ? 'Results appear here as they are scored.'
                  : 'No role here matches your profile well enough yet.'
              }
            />
          ) : (
            <div className="col g4">
              {groups.fit.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  chosen={chosen.includes(job.id)}
                  onChoose={(on) => toggle(job.id, on)}
                  onOpen={() => openUrl.mutate(job.url)}
                />
              ))}
            </div>
          )}
        </SidePanel>
        <p className="t-caption">
          Company scan never applies. Give the job IDs to your friend, or apply yourself from each
          posting.
        </p>
      </div>
      <aside className="page-side">
        {s.status !== 'RUNNING' && s.status !== 'FAILED' ? (
          <ReferralPanel scan={s} unsaved={changed} onOpenPlugin={onOpenPlugin} desktop={desktop} />
        ) : null}

        {groups.notAFit.length > 0 ? (
          <SidePanel eyebrow="Left out" title={`Not a fit (${groups.notAFit.length})`}>
            <ShortList jobs={groups.notAFit} onOpen={(u) => openUrl.mutate(u)} />
          </SidePanel>
        ) : null}
        {groups.unscored.length > 0 && !busy ? (
          <SidePanel eyebrow="Left out" title={`Not scored (${groups.unscored.length})`}>
            <ShortList jobs={groups.unscored} onOpen={(u) => openUrl.mutate(u)} />
          </SidePanel>
        ) : null}
      </aside>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="col g1">
      <span className="t-eyebrow">{label}</span>
      <span className="t-body">{value}</span>
    </div>
  );
}

function JobCard({
  job,
  chosen,
  onChoose,
  onOpen,
}: {
  job: ScannedJob;
  chosen: boolean;
  onChoose: (on: boolean) => void;
  onOpen: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <article
      aria-label={job.title}
      className="col g3 p4"
      style={{ ...CARD, borderColor: chosen ? 'var(--primary-border)' : 'var(--border)' }}
    >
      <div className="row g4 items-start justify-between">
        <div className="col g1 flex-1">
          <div className="row g3 items-center wrap">
            <Checkbox
              checked={chosen}
              onCheckedChange={onChoose}
              aria-label={`Refer me: ${job.title}`}
            />
            <span className="cell-title">{job.title}</span>
          </div>
          <span className="t-caption">
            Job ID {job.id} · {job.location || job.country}
            {job.workplace ? ` · ${job.workplace}` : ''}
            {job.postedAt ? ` · posted ${formatDate(job.postedAt)}` : ''}
          </span>
        </div>
        <div className="row g3 items-center">
          <MatchCell score={job.score} />
          <Button size="xs" variant="ghost" icon="externalLink" onClick={onOpen}>
            Posting
          </Button>
        </div>
      </div>
      {job.abroad ? <p className="t-small text-warning">{job.abroad}</p> : null}
      <div className="grid grid-3 g4">
        <div>
          <div className="t-eyebrow mb1 text-success">✓ Pulls it up</div>
          <Chips items={job.pullsUp} tone="success" empty="—" />
        </div>
        <div>
          <div className="t-eyebrow mb1 text-warning">~ Pulls it down</div>
          <Chips items={job.pullsDown} tone="warning" empty="—" />
        </div>
        <div>
          <div className="t-eyebrow mb1">To brush up</div>
          <Chips items={job.gaps} tone="info" empty="Nothing big" />
        </div>
      </div>
      <div>
        <Button
          size="xs"
          variant="ghost"
          icon={open ? 'chevronDown' : 'chevronRight'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? 'Hide' : 'Show'} the {job.requirements.length} requirements
        </Button>
        {open ? <Requirements items={job.requirements} /> : null}
      </div>
    </article>
  );
}

function Requirements({ items }: { items: RequirementCheck[] }) {
  return (
    <ul className="col g2 mt2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map((r, i) => {
        const st = REQUIREMENT[r.status];
        return (
          <li
            key={i}
            className="t-small"
            style={{
              display: 'grid',
              gridTemplateColumns: '18px minmax(0, 1fr)',
              gap: 10,
              alignItems: 'start',
            }}
          >
            <span className={st.className} style={{ fontWeight: 700 }} aria-hidden>
              {st.mark}
            </span>
            <span className="col g1" style={{ minWidth: 0 }}>
              <span>
                {r.text}
                {r.mustHave ? <span className="t-caption"> (must have)</span> : null}
                <span className={st.className}> · {st.label}</span>
              </span>
              {r.evidence || r.note ? (
                <span className="t-caption">
                  {r.evidence ? (
                    <>
                      From your profile: <q>{r.evidence}</q>
                      {r.note ? '. ' : ''}
                    </>
                  ) : null}
                  {r.note}
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function ShortList({ jobs, onOpen }: { jobs: ScannedJob[]; onOpen: (url: string) => void }) {
  return (
    <ul className="col g2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {jobs.map((j) => (
        <li key={j.id} className="row g3 items-center justify-between p3" style={CARD}>
          <span className="col">
            <span>
              {j.title} <span className="t-caption">· {j.id}</span>
            </span>
            <span className="t-caption">{j.reason ?? ''}</span>
          </span>
          <Button size="xs" variant="ghost" icon="externalLink" onClick={() => onOpen(j.url)}>
            Posting
          </Button>
        </li>
      ))}
    </ul>
  );
}

// ---- the referral pack ----------------------------------------------------------------------

function ReferralPanel({
  scan,
  unsaved,
  onOpenPlugin,
  desktop,
}: {
  scan: CompanyScan;
  unsaved: boolean;
  onOpenPlugin?: (pluginId: string) => void;
  desktop: boolean;
}) {
  const make = useMakeReferralPack();
  const saveNote = useSaveReferralNote();
  const openPath = useOpenPath();
  const [friend, setFriend] = useState(scan.pack?.friendName ?? '');
  const [mode, setMode] = useState<'shared' | 'per-job'>(scan.pack?.perJob ? 'per-job' : 'shared');
  const [note, setNote] = useState<string | null>(null);
  const pack = scan.pack;
  const noteText = note ?? pack?.note ?? '';
  const chosen = scan.chosenIds
    .map((id) => scan.jobs.find((j) => j.id === id))
    .filter((j): j is ScannedJob => Boolean(j));

  useEffect(() => setNote(null), [pack?.note]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(noteText);
      toast.show({ type: 'success', title: 'Copied the note' });
    } catch {
      toast.show({ type: 'error', title: "Couldn't copy; select the text and copy it yourself." });
    }
  };

  return (
    <SidePanel
      eyebrow="For your friend"
      title="Referral pack"
      tone={chosen.length > 0 && !pack ? 'focus' : 'default'}
    >
      <ErrorBanner error={make.error} title="Couldn't make the pack" />
      {chosen.length === 0 ? (
        <p className="t-caption">
          Tick the roles you want your friend to refer you for, then save your choice.
        </p>
      ) : (
        <div className="col g4">
          <div>
            <div className="t-eyebrow mb1">Chosen ({chosen.length})</div>
            <ul className="col g1" style={{ margin: 0, paddingLeft: 18 }}>
              {chosen.map((j) => (
                <li key={j.id}>
                  {j.title} · <span className="t-code">{j.id}</span> ·{' '}
                  <a className="link" href={j.url} target="_blank" rel="noreferrer">
                    link
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <div className="col g4">
            <Field label="Friend's first name" hint="Optional, for the greeting.">
              <Input value={friend} onChange={(e) => setFriend(e.target.value)} />
            </Field>
            <SegmentedControl
              label="Resume"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'shared', label: 'One shared resume' },
                { value: 'per-job', label: 'One per job' },
              ]}
            />
            <div>
              <Button
                variant="primary"
                icon="sparkles"
                loading={make.isPending}
                disabled={unsaved || scan.status === 'PACKING'}
                onClick={() =>
                  make.mutate({
                    id: scan.id,
                    perJob: mode === 'per-job',
                    friendName: friend.trim() || null,
                  })
                }
              >
                {pack ? 'Make it again' : 'Make referral pack'}
              </Button>
              {unsaved ? <div className="t-caption mt1">Save your choice first.</div> : null}
            </div>
          </div>
        </div>
      )}

      {pack ? (
        <div className="col g5 mt4">
          <div className="col g3">
            <Field label="Note for your friend" hint="Read it, change anything, then copy it.">
              <Textarea rows={12} value={noteText} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <div className="row g2">
              <Button size="sm" icon="copy" onClick={() => void copy()}>
                Copy
              </Button>
              {note !== null && note !== pack.note ? (
                <Button
                  size="sm"
                  variant="subtle"
                  icon="save"
                  loading={saveNote.isPending}
                  onClick={() => saveNote.mutate({ id: scan.id, note: noteText })}
                >
                  Save the note
                </Button>
              ) : null}
            </div>
          </div>
          <div className="col g4">
            <div>
              <div className="t-eyebrow mb2">Resume</div>
              {pack.resumes.length === 0 ? (
                <p className="t-caption">
                  {scan.status === 'PACKING' ? 'Writing the resume…' : 'No resume yet.'}
                </p>
              ) : (
                <ul className="col g2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {pack.resumes.map((r) => (
                    <li key={r.resumeId} className="row g2 items-center wrap">
                      <Icon name="fileText" />
                      <span className="flex-1">{r.label}</span>
                      {desktop && r.pdfPath ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => openPath.mutate(r.pdfPath!)}
                        >
                          PDF
                        </Button>
                      ) : null}
                      {desktop && r.docxPath ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => openPath.mutate(r.docxPath!)}
                        >
                          DOCX
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              <p className="t-caption mt2">
                Written only from your profile and CV. Check it before you send it.
              </p>
              {pack.problems.map((p) => (
                <p key={p} className="t-small text-warning">
                  {p}
                </p>
              ))}
            </div>
            <div>
              <div className="t-eyebrow mb2">Brush up before the interview</div>
              {pack.gaps.length === 0 ? (
                <p className="t-caption">No gaps across the chosen roles.</p>
              ) : (
                <ul className="col g2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                  {pack.gaps.map((g) => (
                    <li key={g.gap} className="row g2 items-center justify-between">
                      <span>
                        {g.text}
                        {g.jobs > 1 ? <span className="t-caption"> · {g.jobs} roles</span> : null}
                      </span>
                      {g.pluginId && g.available && onOpenPlugin ? (
                        <Button
                          size="xs"
                          variant="ghost"
                          icon="learn"
                          onClick={() => onOpenPlugin(g.pluginId!)}
                        >
                          Open
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      ) : null}
      {!pack ? null : (
        <p className="t-caption mt4">
          Made {formatDateTime(pack.createdAt)}. Nothing was sent or applied.
        </p>
      )}
    </SidePanel>
  );
}
