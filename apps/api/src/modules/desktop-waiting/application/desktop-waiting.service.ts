import { Injectable } from '@nestjs/common';

import { Problems } from '../../../common/http/problem-details.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { HubService } from '../../hub/application/hub.service.js';
import {
  CANCELLED_WAITING,
  mockTitle,
  prepTitle,
  type WaitingItem,
  type WaitingKind,
} from '../domain/waiting.js';

export interface WaitingView {
  desktopOnline: boolean;
  items: WaitingItem[];
}

/** "Waiting for your desktop": the list and its cancel (docs/surfaces.md). */
@Injectable()
export class DesktopWaitingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hub: HubService,
  ) {}

  async list(userId: string, now = new Date()): Promise<WaitingView> {
    const [preps, mocks] = await Promise.all([
      this.prisma.interviewPrep.findMany({
        where: {
          userId,
          status: 'FAILED',
          questions: { none: {} },
          scheduledAt: { gt: now },
          OR: [{ error: null }, { error: { not: CANCELLED_WAITING } }],
        },
        select: { id: true, company: true, role: true, updatedAt: true },
        orderBy: { updatedAt: 'asc' },
        take: 20,
      }),
      this.prisma.mockInterview.findMany({
        where: { userId, status: 'FAILED', overallScore: null },
        select: {
          id: true,
          updatedAt: true,
          prep: { select: { company: true, role: true } },
        },
        orderBy: { updatedAt: 'asc' },
        take: 20,
      }),
    ]);
    const items: WaitingItem[] = [
      ...preps.map((p) => ({
        kind: 'prep' as const,
        id: p.id,
        title: prepTitle(p.company, p.role),
        since: p.updatedAt.toISOString(),
        link: { page: 'interview-prep' as const, id: p.id },
      })),
      ...mocks.map((m) => ({
        kind: 'mock-report' as const,
        id: m.id,
        title: mockTitle(m.prep.company, m.prep.role),
        since: m.updatedAt.toISOString(),
        link: { page: 'mock-interview' as const, id: m.id },
      })),
    ].sort((a, b) => (a.since < b.since ? -1 : 1));
    return { desktopOnline: this.hub.isDesktopOnline(userId), items };
  }

  /** Stops one waiting item from running when the desktop is back. */
  async cancel(userId: string, kind: WaitingKind, id: string): Promise<WaitingView> {
    if (kind === 'prep') {
      const { count } = await this.prisma.interviewPrep.updateMany({
        where: { id, userId, status: 'FAILED', questions: { none: {} } },
        data: { error: CANCELLED_WAITING },
      });
      if (count === 0) throw Problems.notFound('Waiting interview prep');
    } else {
      const { count } = await this.prisma.mockInterview.updateMany({
        where: { id, userId, status: 'FAILED', overallScore: null },
        data: { status: 'ABANDONED' },
      });
      if (count === 0) throw Problems.notFound('Waiting mock interview feedback');
    }
    return this.list(userId);
  }
}
