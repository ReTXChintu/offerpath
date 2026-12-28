import { CANCELLED_WAITING } from '../domain/waiting.js';

import { DesktopWaitingService } from './desktop-waiting.service.js';

describe('DesktopWaitingService', () => {
  const at = new Date('2026-12-24T05:00:00Z');
  function make(counts = { prep: 1, mock: 1 }) {
    const calls: Record<string, unknown[]> = { prepUpdate: [], mockUpdate: [] };
    const prisma = {
      interviewPrep: {
        findMany: async () => [{ id: 'p1', company: 'Gravity', role: 'Dev', updatedAt: at }],
        updateMany: async (args: unknown) => {
          calls.prepUpdate!.push(args);
          return { count: counts.prep };
        },
      },
      mockInterview: {
        findMany: async () => [
          {
            id: 'm1',
            updatedAt: new Date('2026-12-24T04:00:00Z'),
            prep: { company: null, role: 'Backend engineer' },
          },
        ],
        updateMany: async (args: unknown) => {
          calls.mockUpdate!.push(args);
          return { count: counts.mock };
        },
      },
    };
    const hub = { isDesktopOnline: () => false };
    return {
      service: new DesktopWaitingService(prisma as never, hub as never),
      calls,
    };
  }

  it('lists what waits for the desktop, oldest first, in plain words', async () => {
    const { service } = make();
    const view = await service.list('u1');
    expect(view.desktopOnline).toBe(false);
    expect(view.items.map((i) => [i.kind, i.title, i.link])).toEqual([
      [
        'mock-report',
        'Feedback for your Backend engineer mock interview',
        { page: 'mock-interview', id: 'm1' },
      ],
      ['prep', 'Write the interview prep for Gravity', { page: 'interview-prep', id: 'p1' }],
    ]);
  });

  it('cancels a prep by marking it, and a report by abandoning the interview', async () => {
    const { service, calls } = make();
    await service.cancel('u1', 'prep', 'p1');
    expect(calls.prepUpdate![0]).toMatchObject({
      where: { id: 'p1', userId: 'u1', status: 'FAILED' },
      data: { error: CANCELLED_WAITING },
    });
    await service.cancel('u1', 'mock-report', 'm1');
    expect(calls.mockUpdate![0]).toMatchObject({
      where: { id: 'm1', userId: 'u1', status: 'FAILED', overallScore: null },
      data: { status: 'ABANDONED' },
    });
  });

  it('refuses to cancel what is not waiting (or not the user’s)', async () => {
    const { service } = make({ prep: 0, mock: 0 });
    await expect(service.cancel('u1', 'prep', 'other')).rejects.toBeDefined();
    await expect(service.cancel('u1', 'mock-report', 'other')).rejects.toBeDefined();
  });
});
