import { PGlite } from '@electric-sql/pglite';
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { loadPlugin } from '../loader';
import { needsFreshDatabase, SqlEngine, toSqlStep } from '../sql/engine';

import { tinyPlugin } from './fixtures';

const plugin = loadPlugin(tinyPlugin());
const [, select, insert] = plugin.lessons[0]!.steps.map(toSqlStep);
const starterOf = (i: number) => plugin.lessons[0]!.steps[i]!;
const quickjs = () => newQuickJSWASMModuleFromVariant(variant);
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(plugin.files['seed.sql']!);
});
afterAll(() => db.close());

describe('SqlEngine', () => {
  it('passes the solution and shows its rows', async () => {
    const engine = new SqlEngine(db, quickjs);
    const run = await engine.check(select!, select!.solution!, true);
    expect(run.passed).toBe(true);
    expect(run.output[0]).toMatchObject({ type: 'table', fields: ['name'], rows: [['a'], ['b']] });
  });

  it('fails the starter with a friendly line', async () => {
    const engine = new SqlEngine(db, quickjs);
    const run = await engine.check(select!, 'SELECT id FROM t', true);
    expect(run.passed).toBe(false);
    expect(run.checks.find((c) => !c.ok)?.message).toMatch(/Column names differ/);
  });

  it('reports a SQL error', async () => {
    const engine = new SqlEngine(db, quickjs);
    const run = await engine.check(select!, 'SELEC name FROM t', true);
    expect(run.checks[0]).toMatchObject({ label: 'Your SQL runs', ok: false });
    expect(run.checks[0]!.message).toMatch(/syntax error/);
  });

  it('keeps a read-only check from changing the database', async () => {
    const engine = new SqlEngine(db, quickjs);
    await engine.check(select!, 'DELETE FROM t RETURNING name', true);
    const rows = await db.query('SELECT count(*)::int AS n FROM t');
    expect(rows.rows[0]).toEqual({ n: 2 });
  });

  it('runs a state check in QuickJS, with before()', async () => {
    const fresh = new PGlite();
    await fresh.exec(plugin.files['seed.sql']!);
    const engine = new SqlEngine(fresh, quickjs, plugin.files['lib.js']);
    const run = await engine.check(insert!, insert!.solution!, false);
    expect(run.checks).toEqual([
      expect.objectContaining({ label: 'Row 3 is there', ok: true }),
      expect.objectContaining({ label: 'Two rows before', ok: true }),
    ]);
    const starter = await engine.check(insert!, starterOf(2).starter!, false);
    expect(starter.passed).toBe(false);
    await fresh.close();
  });

  it('knows which checks need a fresh database', () => {
    expect(needsFreshDatabase(select!, 'SELECT 1')).toBe(false);
    expect(needsFreshDatabase(select!, 'BEGIN; SELECT 1; COMMIT')).toBe(true);
    expect(needsFreshDatabase(insert!, 'SELECT 1')).toBe(true);
  });
});
