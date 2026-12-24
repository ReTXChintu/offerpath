import type { QuickJSWASMModule } from 'quickjs-emscripten-core';

import { allPassed, type CheckResult, type CheckRun, type RunOutput, type Step } from '../format';
import { runInQuickJS } from '../quickjs/host';
import { asCheckResults, moduleToScript, TESTER_PRELUDE } from '../quickjs/check-script';

import { compareChecks, type ResultSet } from './compare';
import { firstWord, isReadOnlyScript, splitSql } from './split';

/** The part of PGlite the engine uses (so tests can pass a fake). */
export interface SqlDatabase {
  exec(
    sql: string,
    options?: Record<string, unknown>,
  ): Promise<
    { fields?: { name: string }[]; rows?: unknown[]; affectedRows?: number; command?: string }[]
  >;
  query(
    sql: string,
    params?: unknown[],
    options?: Record<string, unknown>,
  ): Promise<{ rows: unknown[] }>;
  isInTransaction?(): boolean;
}

/** What the engine needs to know about a step. */
export interface SqlStep {
  key: string;
  title: string;
  check: { type: 'result'; ordered: boolean } | { type: 'script' } | { type: 'lib' };
  solution?: string;
  checks?: string;
}

export const MAX_SHOWN_ROWS = 200;

export const toSqlStep = (step: Step): SqlStep => ({
  key: step.key,
  title: step.title,
  check: step.check ?? { type: 'result', ordered: false },
  solution: step.solution,
  checks: step.checks,
});

interface StatementResult {
  sql: string;
  command: string;
  fields: string[];
  rows: (string | null)[][];
  rowCount: number;
  affected: number;
  ms: number;
  notices: string[];
}

interface ScriptRun {
  results: StatementResult[];
  error?: { message: string; statement: string; index: number };
  rolledBack?: boolean;
}

// Every value comes back as the text Postgres prints, as psql shows it.
// (Passed per query: PGlite copies a global option, which would lose the Proxy.)
const rawText = new Proxy({}, { get: () => (x: unknown) => x });
const RAW = { parsers: rawText };

const textOf = (v: unknown): string | null => (v === undefined || v === null ? null : String(v));

/**
 * Does this check need a database of its own? Read-only scripts run inside
 * "BEGIN READ ONLY … ROLLBACK" on a shared, warm database; anything else
 * (a state check, DDL, transactions) gets a fresh copy, thrown away after.
 */
export function needsFreshDatabase(step: SqlStep, code: string): boolean {
  return !(
    step.check.type === 'result' &&
    isReadOnlyScript(splitSql(code)) &&
    isReadOnlyScript(splitSql(step.solution ?? ''))
  );
}

/**
 * Runs the learner's SQL and checks it on one PGlite database. The worker
 * (or `pnpm plugins:verify`) owns the database; a run that takes too long is
 * stopped by killing the worker, since statement_timeout does not fire in PGlite.
 */
export class SqlEngine {
  private readonly expected = new Map<string, ResultSet>();

  constructor(
    private readonly db: SqlDatabase,
    private readonly quickjs: () => Promise<QuickJSWASMModule>,
    private readonly checkLib = '',
  ) {}

  private async runStatements(statements: string[]): Promise<ScriptRun> {
    const results: StatementResult[] = [];
    for (let i = 0; i < statements.length; i++) {
      const sql = statements[i]!;
      const notices: string[] = [];
      const started = performance.now();
      try {
        const res = await this.db.exec(sql, {
          ...RAW,
          rowMode: 'array',
          onNotice: (n: { message?: string }) => notices.push(n.message ?? ''),
        });
        const last = res[res.length - 1] ?? {};
        const rows = ((last.rows ?? []) as unknown[][]).map((r) => r.map(textOf));
        results.push({
          sql,
          command: last.command ?? firstWord(sql).toUpperCase(),
          fields: (last.fields ?? []).map((f) => f.name),
          rows,
          rowCount: rows.length,
          affected: last.affectedRows ?? 0,
          ms: Math.round((performance.now() - started) * 10) / 10,
          notices,
        });
      } catch (e) {
        return {
          results,
          error: { message: (e as Error).message ?? String(e), statement: sql, index: i },
        };
      }
    }
    return { results };
  }

  private async inTransaction(): Promise<boolean> {
    if (this.db.isInTransaction) return this.db.isInTransaction();
    const r = await this.db.query(`SELECT now() <> statement_timestamp() AS open`, [], RAW);
    return (r.rows[0] as { open?: string } | undefined)?.open === 't';
  }

  private async closeOpenTransaction(run: ScriptRun) {
    if (await this.inTransaction()) {
      await this.db.exec('ROLLBACK');
      run.rolledBack = true;
    }
  }

  private async readOnly(statements: string[]): Promise<ScriptRun> {
    await this.db.exec('BEGIN READ ONLY');
    await this.db.query('SELECT 1'); // takes the snapshot, so SET TRANSACTION READ WRITE can't sneak in
    try {
      return await this.runStatements(statements);
    } finally {
      if (await this.inTransaction()) await this.db.exec('ROLLBACK');
    }
  }

  /** Runs a script; changes stay unless `readOnly`. */
  async run(sql: string, readOnly: boolean): Promise<ScriptRun> {
    const statements = splitSql(sql);
    if (!statements.length) return { results: [] };
    const out = readOnly ? await this.readOnly(statements) : await this.runStatements(statements);
    if (!readOnly) await this.closeOpenTransaction(out);
    return out;
  }

  private async expectedFor(step: SqlStep, readOnly: boolean): Promise<ResultSet> {
    // Keyed by the solution too: a review variant is the same step with another solution.
    const cacheKey = `${step.key}\u0000${step.solution ?? ''}`;
    const cached = this.expected.get(cacheKey);
    if (cached) return cached;
    const out = await this.run(step.solution ?? '', readOnly);
    if (out.error) throw new Error(`The solution of "${step.key}" failed: ${out.error.message}`);
    const last = lastWithFields(out.results);
    if (!last) throw new Error(`The solution of "${step.key}" returns no rows.`);
    const expected = { fields: last.fields, rows: last.rows };
    this.expected.set(cacheKey, expected);
    return expected;
  }

  private q = async (sql: string, params?: unknown[]) => {
    const r = await this.db.query(sql, params ?? [], RAW);
    return r.rows;
  };

  /** Checks the learner's SQL. `readOnly` says this database is shared (see needsFreshDatabase). */
  async check(step: SqlStep, code: string, readOnly: boolean): Promise<CheckRun> {
    const started = performance.now();
    const done = (checks: CheckResult[], output: RunOutput[]): CheckRun => ({
      passed: allPassed(checks),
      checks,
      output,
      ms: Math.round(performance.now() - started),
    });
    const statements = splitSql(code);
    if (!statements.length) {
      return done(
        [
          {
            id: 'sql',
            label: 'Write some SQL',
            ok: false,
            message: 'The editor only has comments.',
          },
        ],
        [],
      );
    }

    if (step.check.type === 'result') {
      const expected = await this.expectedFor(step, readOnly);
      const out = readOnly ? await this.readOnly(statements) : await this.runStatements(statements);
      if (!readOnly) await this.closeOpenTransaction(out);
      const output = outputOf(out);
      if (out.error) return done([sqlErrorCheck(out.error.message)], output);
      const mine = lastWithFields(out.results);
      return done(
        compareChecks(expected, mine ? { fields: mine.fields, rows: mine.rows } : null, {
          ordered: step.check.ordered,
        }),
        output,
      );
    }

    if (step.check.type !== 'script' || !step.checks) {
      throw new Error(`Step "${step.key}" has no SQL check.`);
    }

    // A state check: look at the database after the learner's SQL ran.
    const quickjs = await this.quickjs();
    const script = moduleToScript(step.checks);
    const sources = [
      { name: 'tester.js', code: TESTER_PRELUDE },
      ...(this.checkLib ? [{ name: 'check-lib.js', code: this.checkLib }] : []),
      { name: 'checks.js', code: script },
    ];
    const functions = {
      q: (sql: unknown, params: unknown) => this.q(String(sql), params as unknown[] | undefined),
      'db.exec': async (sql: unknown) => {
        await this.db.exec(String(sql));
        return null;
      },
      explain: async (query: unknown) =>
        ((await this.q('EXPLAIN ' + String(query))) as Record<string, string>[])
          .map((r) => r['QUERY PLAN'])
          .join('\n'),
    };
    const before = await runInQuickJS(quickjs, {
      sources,
      call: `__exports.before ? __exports.before({ q }) : undefined`,
      functions,
      timeoutMs: 15_000,
    });
    if (before.error)
      throw new Error(`The check of "${step.key}" failed before your SQL: ${before.error}`);

    const out = await this.runStatements(statements);
    await this.closeOpenTransaction(out);
    const output = outputOf(out);
    if (out.error) return done([sqlErrorCheck(out.error.message)], output);

    const verdict = await runInQuickJS(quickjs, {
      sources,
      call: `(async () => {
        const t = __makeTester();
        const ctx = {
          q, db: { exec: db.exec }, explain,
          before: __before, sql: __sql, code: __sql, statements: __statements,
          results: __results, rolledBack: __rolledBack,
        };
        await __exports.default(ctx, t);
        return t.results;
      })()`,
      globals: {
        __before: before.value ?? null,
        __sql: code,
        __statements: statements,
        __results: out.results,
        __rolledBack: !!out.rolledBack,
      },
      functions,
      timeoutMs: 15_000,
    });
    if (verdict.error) {
      return done(
        [{ id: 'check', label: 'The check ran', ok: false, message: verdict.error }],
        output,
      );
    }
    const checks = asCheckResults(verdict.value);
    return done(
      checks.length
        ? checks
        : [
            {
              id: 'check',
              label: 'The check ran',
              ok: false,
              message: 'The check reported nothing.',
            },
          ],
      output,
    );
  }
}

function lastWithFields(results: StatementResult[]): StatementResult | undefined {
  return [...results].reverse().find((r) => r.fields.length > 0);
}

function sqlErrorCheck(message: string): CheckResult {
  return {
    id: 'sql',
    label: 'Your SQL runs',
    ok: false,
    message: `Your SQL has an error: ${message}`,
  };
}

/** The learner's last result table (or error) for the output panel. */
function outputOf(run: ScriptRun): RunOutput[] {
  const out: RunOutput[] = [];
  const last = lastWithFields(run.results);
  if (last) {
    out.push({
      type: 'table',
      fields: last.fields,
      rows: last.rows.slice(0, MAX_SHOWN_ROWS),
      total: last.rowCount,
    });
  } else if (run.results.length && !run.error) {
    const r = run.results[run.results.length - 1]!;
    out.push({
      type: 'text',
      tone: 'ok',
      text: `${r.command}${r.affected ? `: ${r.affected} row(s)` : ''}`,
    });
  }
  const notices = run.results.flatMap((r) => r.notices);
  if (notices.length) out.push({ type: 'logs', lines: notices });
  if (run.error) out.push({ type: 'text', tone: 'error', text: run.error.message });
  if (run.rolledBack) {
    out.push({
      type: 'text',
      tone: 'info',
      text: 'A transaction was still open at the end, so it was rolled back.',
    });
  }
  return out;
}
