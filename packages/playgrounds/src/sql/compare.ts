import type { CheckResult } from '../format';

/**
 * Compares the learner's result set with the solution's. Values arrive as
 * the text PostgreSQL prints. Numbers compare as numbers (5 equals 5.00);
 * everything else as text. (From the SQL playground's engine/compare.js, with
 * each rule as its own check line.)
 */
export interface ResultSet {
  fields: string[];
  rows: (string | null)[][];
}

const NUM = /^-?\d+(\.\d+)?([eE][-+]?\d+)?$/;

function sameValue(a: string | null, b: string | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (NUM.test(a) && NUM.test(b)) {
    const x = Number(a);
    const y = Number(b);
    return Math.abs(x - y) <= 1e-6 * Math.max(1, Math.abs(x), Math.abs(y));
  }
  return false;
}

function canon(v: string | null): string {
  if (v === null) return '\u0000NULL';
  if (NUM.test(v)) return 'n:' + Number(v).toPrecision(12);
  return 's:' + v;
}

const show = (row: (string | null)[] | undefined) =>
  row ? '(' + row.map((v) => (v === null ? 'NULL' : v)).join(', ') + ')' : '(no row)';

const sortRows = (rows: (string | null)[][]) => {
  const key = (r: (string | null)[]) => r.map(canon).join('\u0001');
  return [...rows].sort((x, y) => (key(x) < key(y) ? -1 : key(x) > key(y) ? 1 : 0));
};

/** One verdict, as the playground worded it. */
export function compareResults(
  expected: ResultSet,
  actual: ResultSet | null | undefined,
  { ordered = false } = {},
): { ok: boolean; message: string } {
  const lines = compareChecks(expected, actual, { ordered });
  const bad = lines.find((l) => !l.ok);
  return bad
    ? { ok: false, message: bad.message ?? bad.label }
    : { ok: true, message: lines.at(-1)?.message ?? 'Correct!' };
}

/**
 * The same comparison as separate check lines: columns, row count, rows.
 * The first red line stops the rest; they would only repeat it.
 */
export function compareChecks(
  expected: ResultSet,
  actual: ResultSet | null | undefined,
  { ordered = false } = {},
): CheckResult[] {
  if (!actual) {
    return [
      {
        id: 'returns-rows',
        label: 'Your SQL returns rows',
        ok: false,
        message: 'Your SQL did not return any rows. Write a SELECT (or add RETURNING).',
      },
    ];
  }
  const out: CheckResult[] = [];
  const ef = expected.fields;
  const af = actual.fields;
  const lower = (a: string[]) => a.map((f) => f.toLowerCase());
  const columnsLabel = `Columns are ${ef.join(', ')}`;
  if (ef.length !== af.length) {
    out.push({
      id: 'columns',
      label: columnsLabel,
      ok: false,
      expected: `${ef.length} column(s): ${ef.join(', ')}`,
      got: `${af.length}: ${af.join(', ')}`,
      message: `Column count differs: expected ${ef.length} column(s) [${ef.join(', ')}], you returned ${af.length} [${af.join(', ')}].`,
    });
    return out;
  }
  if (lower(ef).join('|') !== lower(af).join('|')) {
    const sameSet = [...lower(ef)].sort().join('|') === [...lower(af)].sort().join('|');
    out.push({
      id: 'columns',
      label: columnsLabel,
      ok: false,
      expected: ef.join(', '),
      got: af.join(', '),
      message: sameSet
        ? `Same columns but in a different order. Expected: ${ef.join(', ')}. Yours: ${af.join(', ')}.`
        : `Column names differ. Expected: ${ef.join(', ')}. Yours: ${af.join(', ')}. Use AS to rename a column.`,
    });
    return out;
  }
  out.push({ id: 'columns', label: columnsLabel, ok: true });

  const er = expected.rows;
  const ar = actual.rows;
  const countLabel = `${er.length} row(s)`;
  if (er.length !== ar.length) {
    out.push({
      id: 'row-count',
      label: countLabel,
      ok: false,
      expected: `${er.length} row(s)`,
      got: `${ar.length}`,
      message: `Row count differs: expected ${er.length} row(s), you returned ${ar.length}.`,
    });
    return out;
  }
  out.push({ id: 'row-count', label: countLabel, ok: true });

  const e = ordered ? er : sortRows(er);
  const a = ordered ? ar : sortRows(ar);
  const rowsLabel = ordered ? 'Rows match, in the right order' : 'Rows match';
  for (let i = 0; i < e.length; i++) {
    const erow = e[i]!;
    const arow = a[i]!;
    for (let j = 0; j < erow.length; j++) {
      if (!sameValue(erow[j] ?? null, arow[j] ?? null)) {
        out.push({
          id: 'rows',
          label: rowsLabel,
          ok: false,
          expected: show(erow),
          got: show(arow),
          message: ordered
            ? `Row ${i + 1} differs (order matters here). Expected ${show(erow)}, yours ${show(arow)}. Column "${ef[j]}".`
            : `The rows differ. First difference (after sorting both): expected ${show(erow)}, yours ${show(arow)}. Column "${ef[j]}".`,
        });
        return out;
      }
    }
  }
  out.push({
    id: 'rows',
    label: rowsLabel,
    ok: true,
    message: `Correct! ${er.length} row(s) match${ordered ? ', in the right order' : ''}.`,
  });
  return out;
}
