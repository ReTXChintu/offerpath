import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import { mentions, sameName } from '../../../common/company-names.js';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { HuntViewsService } from '../../sync/application/hunt-views.service.js';
import { type JsonDoc, SyncService } from '../../sync/application/sync.service.js';

import { CvService } from './cv.service.js';
import { InterviewPrepService, type JdSource } from './interview-prep.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Interviews this far ahead get a prep. */
const AHEAD_DAYS = 60;
/** A prep the user made by hand this close to an interview is that interview's. */
const SAME_DAY_MS = DAY_MS;
/** Writes from the desktop come in bursts; one look after they settle. */
const SETTLE_MS = 3_000;
/** A look at everyone now and then, for interviews synced while the server was down. */
const SWEEP_EVERY_MS = 30 * 60_000;
const JD_MAX = 12_000;

export interface InterviewJd {
  text: string;
  source: JdSource;
}

/**
 * Every interview recorded on an application, by hand or from an invite
 * email, gets an interview prep by itself: the company, role and date from
 * the application, the CV from the synced profile, and the job description
 * from the invite email when it had one, otherwise from the job Offerpath
 * applied to.
 *
 * Each interview is linked to its prep once. A prep the user made by hand
 * for the same company around the same time is taken as that interview's;
 * a prep the user deletes is not made again; a new date moves the prep; a
 * description that arrives later by email replaces the posting's while no
 * question has been practised yet.
 */
@Injectable()
export class AutoPrepService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AutoPrepService.name);
  private readonly timers = new Map<string, NodeJS.Timeout>();
  /** One sweep per user at a time; a change during one runs another after it. */
  private readonly sweeping = new Map<string, Promise<void>>();
  private readonly again = new Set<string>();
  private unsubscribe: (() => void) | null = null;
  private interval: NodeJS.Timeout | null = null;
  private startup: NodeJS.Timeout | null = null;
  /** Set on shutdown: no new sweep starts, and one under way stops early. */
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: SyncService,
    private readonly hunt: HuntViewsService,
    private readonly preps: InterviewPrepService,
    private readonly cv: CvService,
  ) {}

  onApplicationBootstrap(): void {
    this.unsubscribe = this.sync.onChange((userId, collection) => {
      if (collection === 'applications' || collection === 'jobs') this.soon(userId);
    });
    this.interval = setInterval(() => void this.sweepEveryone(), SWEEP_EVERY_MS);
    this.interval.unref();
    this.startup = setTimeout(() => void this.sweepEveryone(), 5_000);
    this.startup.unref();
  }

  /** Waits for a sweep under way, so nothing writes after the app has closed. */
  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    this.unsubscribe?.();
    if (this.interval) clearInterval(this.interval);
    if (this.startup) clearTimeout(this.startup);
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    await Promise.allSettled([...this.sweeping.values()]);
  }

  /** Looks at this user's interviews once their writes settle. */
  soon(userId: string): void {
    clearTimeout(this.timers.get(userId));
    const timer = setTimeout(() => {
      this.timers.delete(userId);
      void this.sweep(userId);
    }, SETTLE_MS);
    timer.unref();
    this.timers.set(userId, timer);
  }

  private async sweepEveryone(): Promise<void> {
    const users = await this.prisma.syncDocument
      .findMany({
        where: { collection: 'applications', deletedAt: null },
        select: { userId: true },
        distinct: ['userId'],
      })
      .catch(() => []);
    for (const { userId } of users) {
      if (this.stopped) return;
      await this.sweep(userId);
    }
  }

  /** Never throws. */
  async sweep(userId: string): Promise<void> {
    if (this.stopped) return;
    const current = this.sweeping.get(userId);
    if (current) {
      this.again.add(userId);
      return current;
    }
    const run = (async () => {
      do {
        this.again.delete(userId);
        await this.sweepOnce(userId).catch((error: unknown) =>
          this.logger.warn(`Interview preps for ${userId} not updated: ${String(error)}`),
        );
      } while (this.again.has(userId));
    })().finally(() => this.sweeping.delete(userId));
    this.sweeping.set(userId, run);
    return run;
  }

  private async sweepOnce(userId: string): Promise<void> {
    const now = Date.now();
    const interviews = (await this.hunt.applications(userId)).flatMap(({ application, job }) =>
      (Array.isArray(application.interviews) ? (application.interviews as JsonDoc[]) : [])
        .map((interview) => ({
          application,
          job,
          interviewId: str(interview.id),
          at: Date.parse(str(interview.scheduledAt) ?? ''),
        }))
        .filter(
          (i): i is typeof i & { interviewId: string } =>
            i.interviewId !== null && i.at > now && i.at < now + AHEAD_DAYS * DAY_MS,
        ),
    );
    if (interviews.length === 0) return;

    const links = await this.prisma.interviewPrepLink.findMany({ where: { userId } });
    let resume: string | null | undefined;

    for (const { application, job, interviewId, at } of interviews) {
      if (this.stopped) return;
      const applicationId = application.id as string;
      const company = str(job.company);
      const role = str(job.title);
      const jd = interviewJd(application, job);
      const link = links.find(
        (l) => l.applicationId === applicationId && l.interviewId === interviewId,
      );

      if (link) {
        // Deleted by the user: never made again.
        if (!link.prepId) continue;
        await this.keepInStep(userId, link.prepId, at, jd);
        continue;
      }

      // A prep the user made by hand for this interview.
      const own = await this.prisma.interviewPrep.findFirst({
        where: {
          userId,
          links: { none: {} },
          scheduledAt: { gte: new Date(at - SAME_DAY_MS), lte: new Date(at + SAME_DAY_MS) },
        },
        orderBy: { createdAt: 'asc' },
        select: { id: true, company: true },
      });
      const sameCompany =
        own?.company && company
          ? sameName(own.company, company) || mentions(own.company, company)
          : false;
      if (own && sameCompany) {
        await this.prisma.interviewPrepLink.create({
          data: { userId, applicationId, interviewId, prepId: own.id },
        });
        this.logger.log(`Interview ${interviewId} linked to the prep made by hand, ${own.id}`);
        continue;
      }

      const skills = strings(job.skills);
      if (!jd && skills.length === 0) continue;
      if (resume === undefined) resume = await this.cv.fromProfile(userId).catch(() => null);
      const prep = await this.preps.create(
        userId,
        {
          company,
          role,
          jobDescription: jd?.text ?? null,
          technologies: jd ? [] : skills,
          resume: resume ? { text: resume, source: 'profile' } : null,
          scheduledAt: new Date(at).toISOString(),
        },
        { jdSource: jd?.source },
      );
      await this.prisma.interviewPrepLink.create({
        data: { userId, applicationId, interviewId, prepId: prep.id },
      });
      this.logger.log(
        `Prep ${prep.id} made for the ${company ?? 'interview'} interview (description from ${jd?.source ?? 'nowhere'})`,
      );
    }
  }

  /** A moved interview moves its prep; an emailed description replaces the posting's. */
  private async keepInStep(
    userId: string,
    prepId: string,
    at: number,
    jd: InterviewJd | null,
  ): Promise<void> {
    const prep = await this.prisma.interviewPrep.findFirst({
      where: { id: prepId, userId },
      select: {
        scheduledAt: true,
        jdSource: true,
        jobDescription: true,
        questions: { where: { answeredAt: { not: null } }, select: { id: true }, take: 1 },
      },
    });
    if (!prep) return;
    const moved = prep.scheduledAt.getTime() !== at;
    const fromEmail =
      jd?.source === 'email' &&
      prep.jdSource !== 'email' &&
      prep.questions.length === 0 &&
      // Typed by the user: theirs stays.
      (prep.jdSource === 'application' || !prep.jobDescription);
    if (!moved && !fromEmail) return;
    await this.preps.update(
      userId,
      prepId,
      {
        ...(moved ? { scheduledAt: new Date(at).toISOString() } : {}),
        ...(fromEmail ? { jobDescription: jd.text } : {}),
      },
      { jdSource: 'email' },
    );
  }
}

/**
 * The description to prepare from: the newest interview invite's, when the
 * email had one, otherwise the job's own (its description, responsibilities,
 * requirements and skills).
 */
export function interviewJd(application: JsonDoc, job: JsonDoc): InterviewJd | null {
  const replies = Array.isArray(application.replies) ? (application.replies as JsonDoc[]) : [];
  const emailed = replies
    .filter((r) => r.kind === 'INTERVIEW' && str(r.jobDescription))
    .sort((a, b) => String(b.foundAt ?? '').localeCompare(String(a.foundAt ?? '')))[0];
  if (emailed) return { text: str(emailed.jobDescription)!.slice(0, JD_MAX), source: 'email' };

  const sections = [
    str(job.description),
    list('Responsibilities', strings(job.responsibilities)),
    list('Requirements', strings(job.requirements)),
    strings(job.skills).length > 0 ? `Skills: ${strings(job.skills).join(', ')}` : null,
  ].filter((s): s is string => Boolean(s));
  if (!str(job.description) && sections.length < 2) return null;
  return { text: sections.join('\n\n').slice(0, JD_MAX), source: 'application' };
}

function list(title: string, items: string[]): string | null {
  return items.length > 0 ? `${title}:\n${items.map((i) => `- ${i}`).join('\n')}` : null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
        .map((v) => v.trim())
    : [];
}
