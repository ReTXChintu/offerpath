import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { JsonDoc, SyncListener, SyncService } from '../../sync/application/sync.service.js';

import { CompanyScansService, rowFromDoc } from './company-scans.service.js';

type Row = Record<string, unknown> & { userId: string; id: string };

/** Just enough of Prisma and the sync service, in memory. */
function setup() {
  const rows = new Map<string, Row>();
  const key = (userId: string, id: string) => `${userId}/${id}`;
  const docs = new Map<string, JsonDoc>();
  let listener: SyncListener | null = null;
  const prisma = {
    companyScan: {
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { userId_id: { userId: string; id: string } };
        create: Row;
        update: Record<string, unknown>;
      }) => {
        const k = key(where.userId_id.userId, where.userId_id.id);
        rows.set(k, rows.has(k) ? { ...rows.get(k)!, ...update } : { ...create });
      },
      deleteMany: async ({ where }: { where: { userId: string; id: string } }) => {
        rows.delete(key(where.userId, where.id));
        return { count: 1 };
      },
      findMany: async ({ where }: { where: { userId: string } }) =>
        [...rows.values()]
          .filter((r) => r.userId === where.userId)
          .sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime()),
      findUnique: async ({ where }: { where: { userId_id: { userId: string; id: string } } }) =>
        rows.get(key(where.userId_id.userId, where.userId_id.id)) ?? null,
    },
  };
  const sync = {
    onChange: (l: SyncListener) => {
      listener = l;
      return () => (listener = null);
    },
    fetchOne: async (userId: string, _collection: string, id: string) =>
      docs.get(key(userId, id)) ?? null,
  };
  const service = new CompanyScansService(
    prisma as unknown as PrismaService,
    sync as unknown as SyncService,
  );
  service.onApplicationBootstrap();
  return {
    service,
    rows,
    put: (userId: string, doc: JsonDoc) => docs.set(key(userId, String(doc.id)), doc),
    remove: (userId: string, id: string) => docs.delete(key(userId, id)),
    fire: (userId: string, collection: string, id: string) =>
      listener?.(userId, collection as never, id),
  };
}

const scan = (id: string, createdAt: string): JsonDoc => ({
  id,
  userId: 'u1',
  company: 'Honeywell',
  url: 'https://careers.honeywell.com/en/sites/Honeywell',
  system: 'ORACLE',
  status: 'SCORED',
  filters: { locations: ['Bengaluru', 'India'], keywords: [] },
  jobsFound: 12,
  outsideLocations: 4,
  jobs: [
    { id: '101', title: 'Software Engineer', verdict: 'FIT', score: 78 },
    { id: '102', title: 'Firmware Engineer', verdict: 'NOT_A_FIT', score: null },
  ],
  chosenIds: ['101'],
  pack: { note: 'Hi', resumes: [{ resumeId: 'r1', jobIds: ['101'] }], gaps: [] },
  createdAt,
  updatedAt: createdAt,
});

describe('CompanyScansService', () => {
  it('keeps a row per synced scan, with the fit count and resume ids', async () => {
    const t = setup();
    t.put('u1', scan('s1', '2026-12-28T10:00:00Z'));
    await t.service.project('u1', 's1');
    const view = await t.service.get('u1', 's1');
    expect(view.company).toBe('Honeywell');
    expect(view.fitCount).toBe(1);
    expect(view.resumeIds).toEqual(['r1']);
    expect(view.chosenIds).toEqual(['101']);
    expect(view.jobs).toHaveLength(2);
    expect(view).not.toHaveProperty('userId');
  });

  it('follows the sync listener and deletes the row when the document goes', async () => {
    const t = setup();
    t.put('u1', scan('s1', '2026-12-28T10:00:00Z'));
    t.fire('u1', 'company_scans', 's1');
    t.fire('u1', 'jobs', 's1'); // other collections are ignored
    await new Promise((r) => setTimeout(r, 0));
    expect(t.rows.size).toBe(1);
    t.remove('u1', 's1');
    await t.service.project('u1', 's1');
    expect(t.rows.size).toBe(0);
  });

  it('lists only the user’s own scans, newest first', async () => {
    const t = setup();
    t.put('u1', scan('old', '2026-12-01T10:00:00Z'));
    t.put('u1', scan('new', '2026-12-28T10:00:00Z'));
    t.put('u2', { ...scan('theirs', '2026-12-28T11:00:00Z'), userId: 'u2' });
    for (const [u, id] of [
      ['u1', 'old'],
      ['u1', 'new'],
      ['u2', 'theirs'],
    ] as const) {
      await t.service.project(u, id);
    }
    expect((await t.service.list('u1')).map((s) => s.id)).toEqual(['new', 'old']);
    await expect(t.service.get('u1', 'theirs')).rejects.toBeDefined();
  });

  it('ignores a document that is not a scan', async () => {
    expect(rowFromDoc({ id: 'x' })).toBeNull();
    expect(rowFromDoc({ id: 'x', url: 'u', system: 3, status: 'SCORED' })).toBeNull();
    const t = setup();
    t.put('u1', { id: 'bad', company: 'X' });
    await t.service.project('u1', 'bad');
    expect(t.rows.size).toBe(0);
    const row = rowFromDoc({
      ...scan('s', 'not a date'),
      jobs: 'nope',
      jobsFound: -3,
      chosenIds: [1, 'a'],
    });
    expect(row?.jobs).toEqual([]);
    expect(row?.jobsFound).toBe(0);
    expect(row?.chosenIds).toEqual(['a']);
  });
});
