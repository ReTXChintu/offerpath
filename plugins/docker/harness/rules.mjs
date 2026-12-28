// Small helpers for Compose files and GitHub Actions workflows, so each
// step's checks.js reads like the rule it teaches.

// ---- Compose ----------------------------------------------------------------

/** A service's environment as a map (the list form `KEY=value` too). */
export function envOf(service) {
  const env = service?.environment;
  if (!env) return {};
  if (Array.isArray(env)) {
    return Object.fromEntries(
      env.map((e) => {
        const s = String(e);
        const eq = s.indexOf('=');
        return eq < 0 ? [s, null] : [s.slice(0, eq), s.slice(eq + 1)];
      }),
    );
  }
  return Object.fromEntries(Object.entries(env).map(([k, v]) => [k, v === null ? null : String(v)]));
}

/** depends_on as `{ name: { condition } }` (the short list form means service_started). */
export function dependsOn(service) {
  const d = service?.depends_on;
  if (!d) return {};
  if (Array.isArray(d)) return Object.fromEntries(d.map((n) => [n, { condition: 'service_started' }]));
  return Object.fromEntries(
    Object.entries(d).map(([n, v]) => [n, { condition: 'service_started', ...(v ?? {}) }]),
  );
}

/** Ports as `{ published, target, host, quoted }`, from the short or the long form. */
export function portsOf(service, y, path) {
  return (service?.ports ?? []).map((p, i) => {
    if (typeof p === 'object' && p) return { published: p.published !== undefined && p.published !== null ? String(p.published) : null, target: String(p.target), long: true };
    const s = String(p);
    const parts = s.split(':');
    const target = parts.at(-1).split('/')[0];
    const published = parts.length > 1 ? parts.at(-2) : null;
    const host = parts.length > 2 ? parts.slice(0, -2).join(':') : null;
    const style = y && path ? y.style([...path, i]) : null;
    return { published, target, host, raw: s, quoted: style !== 'PLAIN', number: typeof p === 'number' };
  });
}

/** A healthcheck's test as one string ("CMD-SHELL pg_isready" → "pg_isready"). */
export function healthTest(service) {
  const t = service?.healthcheck?.test;
  if (!t) return '';
  if (typeof t === 'string') return t;
  const [kind, ...rest] = t;
  if (kind === 'NONE') return '';
  return rest.join(' ');
}

/** `${VAR}`, `${VAR:-default}`, `${VAR:?error}` and `$VAR` references in a value. */
export function interpolations(value) {
  const out = [];
  const s = String(value ?? '');
  for (const m of s.matchAll(/\$\{([A-Za-z_][A-Za-z0-9_]*)(?:(:?[-?+])([^}]*))?\}|\$([A-Za-z_][A-Za-z0-9_]*)/g))
    out.push({ name: m[1] ?? m[4], op: m[2] ?? null, arg: m[3] ?? null });
  return out;
}

export const SECRET_NAME = /(PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY|CREDENTIALS?)/i;

/** True when a value is written out in the file (not taken from the environment or a file). */
export const literal = (value) =>
  value !== undefined && value !== null && value !== '' && !interpolations(value).length;

// ---- GitHub Actions -----------------------------------------------------------

/** The workflow's triggers as an object keyed by event name. */
export function triggers(wf) {
  const on = wf?.on ?? wf?.true; // YAML 1.1 readers turn `on` into true; ours doesn't, but be kind.
  if (!on) return {};
  if (typeof on === 'string') return { [on]: {} };
  if (Array.isArray(on)) return Object.fromEntries(on.map((e) => [e, {}]));
  return Object.fromEntries(Object.entries(on).map(([k, v]) => [k, v ?? {}]));
}

export const jobsOf = (wf) => (wf?.jobs && typeof wf.jobs === 'object' ? wf.jobs : {});
export const needsOf = (job) => [].concat(job?.needs ?? []);
export const stepsOf = (job) => (Array.isArray(job?.steps) ? job.steps : []);

/** `owner/repo@ref` in parts, or null for a run step. */
export function usesOf(step) {
  if (!step?.uses) return null;
  const [action, ref = ''] = String(step.uses).split('@');
  return { action: action.toLowerCase(), ref };
}

/** The index of the first step that uses `action` (owner/repo), or -1. */
export const stepIndex = (job, action) =>
  stepsOf(job).findIndex((s) => usesOf(s)?.action === action.toLowerCase());

/** The index of the first run step whose script matches `re`, or -1. */
export const runIndex = (job, re) => stepsOf(job).findIndex((s) => typeof s.run === 'string' && re.test(s.run));

/** A ref that moves under you: a branch name instead of a version tag or a commit SHA. */
export const floatingRef = (ref) => !/^v\d+(\.\d+){0,2}$/.test(ref) && !/^[0-9a-f]{40}$/.test(ref);

/** Every `${{ … }}` expression in a string. */
export const expressions = (s) => [...String(s ?? '').matchAll(/\$\{\{\s*([\s\S]*?)\s*\}\}/g)].map((m) => m[1]);

/** Untrusted event data (titles, branch names, bodies) a run script must not interpolate. */
export const UNTRUSTED =
  /github\.(event\.(pull_request|issue|comment|review|review_comment|discussion|head_commit|commits|pages|workflow_run)|head_ref)/;

/** A job's `if:` as text, without the optional ${{ }}. */
export const condition = (job) =>
  job?.if === undefined ? '' : String(job.if).replace(/^\s*\$\{\{\s*|\s*\}\}\s*$/g, '').trim();
