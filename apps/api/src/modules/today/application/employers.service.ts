import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import type { AppConfig } from '@offerpath/config';

import { Problems } from '../../../common/http/problem-details.js';
import { APP_CONFIG } from '../../../infrastructure/config/config.module.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { HuntViewsService } from '../../sync/application/hunt-views.service.js';
import { SyncService } from '../../sync/application/sync.service.js';
import {
  dueSoon,
  employerReminder,
  employersWaiting,
  type EmployerWaiting,
} from '../domain/employers-waiting.js';

const SWEEP_EVERY_MS = 10 * 60_000;
const DAY_MS = 86_400_000;

/** The day's reminder goes out from this hour, the evening one (due tonight or tomorrow) from that. */
const MORNING_FROM = 9;
const EVENING_FROM = 18;
const QUIET_FROM = 22;

/** The reminders that may go out now, as slots each used once: `2026-12-30:morning`. */
export function reminderSlot(
  now: Date,
  timeZone: string,
): { slot: string; when: 'morning' | 'evening' } | null {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  const hour = Number(parts.hour);
  if (hour < MORNING_FROM || hour >= QUIET_FROM) return null;
  const when = hour >= EVENING_FROM ? 'evening' : 'morning';
  return { slot: `${parts.year}-${parts.month}-${parts.day}:${when}`, when };
}

/**
 * "Employers waiting for you": who asked the user for something, until the
 * user marks it done, with a reminder each morning and another in the evening
 * for what is due that night or the next day. Reminders are notifications like
 * the desktop's own, so the phone gets them while the desktop is off.
 */
@Injectable()
export class EmployersService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EmployersService.name);
  private timer?: NodeJS.Timeout;
  private sweeping: Promise<void> | null = null;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly hunt: HuntViewsService,
    private readonly sync: SyncService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      this.sweeping ??= this.sweep(new Date()).finally(() => (this.sweeping = null));
    }, SWEEP_EVERY_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    await this.sweeping;
  }

  async list(userId: string, now = new Date()): Promise<EmployerWaiting[]> {
    const [items, done] = await Promise.all([
      this.hunt.applications(userId),
      this.prisma.employerReplyDone.findMany({ where: { userId }, select: { replyId: true } }),
    ]);
    return employersWaiting(
      items,
      new Set(done.map((d) => d.replyId)),
      now,
      this.config.env.APP_TIMEZONE,
    );
  }

  /** The user dealt with what this employer asked so far; a newer email opens it again. */
  async done(userId: string, applicationId: string): Promise<EmployerWaiting[]> {
    const waiting = await this.list(userId);
    const entry = waiting.find((w) => w.applicationId === applicationId);
    if (entry) {
      await this.prisma.employerReplyDone.createMany({
        data: entry.replyIds.map((replyId) => ({ userId, replyId, applicationId })),
        skipDuplicates: true,
      });
    } else if (!(await this.sync.fetchOne(userId, 'applications', applicationId))) {
      throw Problems.notFound('Application');
    }
    return waiting.filter((w) => w.applicationId !== applicationId);
  }

  async undo(userId: string, applicationId: string): Promise<EmployerWaiting[]> {
    await this.prisma.employerReplyDone.deleteMany({ where: { userId, applicationId } });
    return this.list(userId);
  }

  // -- Reminders ----------------------------------------------------------------

  /** Reminds everyone who has something waiting. Never throws. */
  async sweep(now: Date): Promise<void> {
    const slot = reminderSlot(now, this.config.env.APP_TIMEZONE);
    if (!slot) return;
    try {
      const [users, sent] = await Promise.all([
        this.prisma.syncDocument.findMany({
          where: { collection: 'applications', deletedAt: null },
          select: { userId: true },
          distinct: ['userId'],
        }),
        this.prisma.employerReminder.findMany({
          where: { slot: slot.slot },
          select: { userId: true },
        }),
      ]);
      const already = new Set(sent.map((s) => s.userId));
      for (const { userId } of users) {
        if (this.stopped) return;
        if (!already.has(userId)) await this.remind(userId, slot, now);
      }
      await this.prisma.employerReminder.deleteMany({
        where: { sentAt: { lt: new Date(now.getTime() - 14 * DAY_MS) } },
      });
    } catch (error) {
      this.logger.warn(`Employer reminders not sent: ${String(error)}`);
    }
  }

  private async remind(
    userId: string,
    { slot, when }: { slot: string; when: 'morning' | 'evening' },
    now: Date,
  ): Promise<void> {
    const waiting = await this.list(userId, now);
    const message = employerReminder(
      when === 'evening' ? dueSoon(waiting, now) : waiting,
      this.config.env.APP_TIMEZONE,
    );
    // Taken before sending: two servers never both send it.
    const { count } = await this.prisma.employerReminder.createMany({
      data: [{ userId, slot }],
      skipDuplicates: true,
    });
    if (!message || count === 0) return;
    const at = now.toISOString();
    const id = `employers-${slot.replace(':', '-')}`;
    await this.sync.upsert(userId, 'notifications', id, {
      id,
      level: 'WARN',
      kind: 'EMPLOYERS_WAITING',
      title: message.title,
      body: message.body,
      linkPage: message.applicationId ? 'application' : 'today',
      linkId: message.applicationId,
      read: false,
      createdAt: at,
      updatedAt: at,
    });
  }
}
