import type { AppConfig } from '@offerpath/config';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { HuntViewsService } from '../../sync/application/hunt-views.service.js';
import type { SyncService } from '../../sync/application/sync.service.js';

import { EmployersService, reminderSlot } from './employers.service.js';

const config = { env: { APP_TIMEZONE: 'Asia/Kolkata' } } as unknown as AppConfig;
/** 10:00 in India. */
const MORNING = new Date('2026-12-30T04:30:00Z');

function setup() {
  const done: { userId: string; replyId: string; applicationId: string }[] = [];
  const slots: { userId: string; slot: string }[] = [];
  const sent: { userId: string; id: string; doc: Record<string, unknown> }[] = [];
  const application = {
    id: 'zorba',
    status: 'APPLIED',
    replies: [
      {
        id: 'r1',
        kind: 'ASSESSMENT',
        summary: 'It is due Monday, Jan 4.',
        foundAt: '2026-12-29T01:00:00Z',
      },
    ] as Record<string, unknown>[],
  };
  const prisma = {
    employerReplyDone: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        done.filter((d) => d.userId === where.userId),
      createMany: async ({ data }: { data: typeof done }) => {
        done.push(...data);
        return { count: data.length };
      },
      deleteMany: async ({ where }: { where: { applicationId: string } }) => {
        const keep = done.filter((d) => d.applicationId !== where.applicationId);
        done.splice(0, done.length, ...keep);
      },
    },
    employerReminder: {
      findMany: async ({ where }: { where: { slot: string } }) =>
        slots.filter((s) => s.slot === where.slot),
      createMany: async ({ data }: { data: typeof slots }) => {
        const fresh = data.filter(
          (d) => !slots.some((s) => s.userId === d.userId && s.slot === d.slot),
        );
        slots.push(...fresh);
        return { count: fresh.length };
      },
      deleteMany: async () => ({ count: 0 }),
    },
    syncDocument: { findMany: async () => [{ userId: 'u1' }] },
  } as unknown as PrismaService;
  const hunt = {
    applications: async (userId: string) =>
      userId === 'u1' ? [{ application, job: { company: 'Zorba', title: 'Engineer' } }] : [],
  } as unknown as HuntViewsService;
  const sync = {
    fetchOne: async (userId: string, _c: string, id: string) =>
      userId === 'u1' && id === 'zorba' ? application : null,
    upsert: async (userId: string, _c: string, id: string, doc: Record<string, unknown>) =>
      void sent.push({ userId, id, doc }),
  } as unknown as SyncService;
  return { svc: new EmployersService(prisma, hunt, sync, config), application, sent };
}

describe('EmployersService', () => {
  it('leaves the list when done, comes back with undo or a newer email', async () => {
    const { svc, application } = setup();
    expect(await svc.list('u1', MORNING)).toHaveLength(1);
    expect(await svc.done('u1', 'zorba')).toEqual([]);
    expect(await svc.list('u1', MORNING)).toEqual([]);
    // Pressing Done twice is fine.
    expect(await svc.done('u1', 'zorba')).toEqual([]);
    await svc.undo('u1', 'zorba');
    expect(await svc.list('u1', MORNING)).toHaveLength(1);
    await svc.done('u1', 'zorba');
    application.replies.push({ id: 'r2', kind: 'QUESTION', foundAt: '2026-12-30T01:00:00Z' });
    expect((await svc.list('u1', MORNING))[0]).toMatchObject({ kind: 'QUESTION', emails: 1 });
  });

  it("never touches someone else's application", async () => {
    const { svc } = setup();
    await expect(svc.done('u2', 'zorba')).rejects.toThrow();
  });

  it('reminds once a morning until it is done', async () => {
    const { svc, sent } = setup();
    await svc.sweep(MORNING);
    await svc.sweep(new Date(MORNING.getTime() + 600_000));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.doc).toMatchObject({
      title: 'Zorba is waiting for you',
      linkPage: 'application',
      linkId: 'zorba',
      read: false,
    });
    await svc.sweep(new Date(MORNING.getTime() + 86_400_000));
    expect(sent).toHaveLength(2);
    await svc.done('u1', 'zorba');
    await svc.sweep(new Date(MORNING.getTime() + 2 * 86_400_000));
    expect(sent).toHaveLength(2);
  });

  it('reminds in the evening only about what is due that night or the next day', async () => {
    const { svc, sent } = setup();
    await svc.sweep(new Date('2026-12-30T13:00:00Z'));
    expect(sent).toHaveLength(0);
    await svc.sweep(new Date('2027-01-03T13:00:00Z'));
    expect(sent.map((s) => s.id)).toEqual(['employers-2027-01-03-evening']);
  });

  it('is quiet at night', () => {
    const at = (iso: string) => reminderSlot(new Date(iso), 'Asia/Kolkata')?.slot ?? null;
    expect(at('2026-12-30T02:00:00Z')).toBeNull(); // 07:30
    expect(at('2026-12-30T04:00:00Z')).toBe('2026-12-30:morning'); // 09:30
    expect(at('2026-12-30T12:30:00Z')).toBe('2026-12-30:evening'); // 18:00
    expect(at('2026-12-30T17:00:00Z')).toBeNull(); // 22:30
  });
});
