import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import type { HuntViewsService } from '../../sync/application/hunt-views.service.js';
import type { SyncService } from '../../sync/application/sync.service.js';

import { AutoPrepService, interviewJd } from './auto-prep.service.js';
import type { CvService } from './cv.service.js';
import type { InterviewPrepService } from './interview-prep.service.js';

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const JOB = {
  id: 'j1',
  company: 'Gravity Engineering Services',
  title: 'Senior Full Stack Developer',
  description: 'Build MERN apps with AI features.',
  responsibilities: ['Build APIs'],
  requirements: ['3-6 years'],
  skills: ['React', 'Node.js'],
};

interface Prep {
  id: string;
  userId: string;
  company: string | null;
  scheduledAt: Date;
  jobDescription: string | null;
  jdSource: string | null;
  answered: boolean;
}

/** Just enough of Prisma and the prep service for the automatic preps, in memory. */
function setup(options: { applications: Record<string, unknown>[]; preps?: Prep[] }) {
  const preps: Prep[] = options.preps ?? [];
  const links: {
    userId: string;
    applicationId: string;
    interviewId: string;
    prepId: string | null;
  }[] = [];
  const created: Record<string, unknown>[] = [];
  const updated: { id: string; change: Record<string, unknown>; jdSource?: string }[] = [];

  const prisma = {
    interviewPrepLink: {
      findMany: async () => links,
      create: async ({ data }: { data: (typeof links)[number] }) => {
        links.push(data);
        return data;
      },
    },
    interviewPrep: {
      findFirst: async ({
        where,
      }: {
        where: { id?: string; scheduledAt: { gte: Date; lte: Date } };
      }) => {
        if (where.id) {
          const p = preps.find((x) => x.id === where.id);
          return p ? { ...p, questions: p.answered ? [{ id: 'q' }] : [] } : null;
        }
        const from = where.scheduledAt.gte.getTime();
        const to = where.scheduledAt.lte.getTime();
        return (
          preps.find(
            (p) =>
              !links.some((l) => l.prepId === p.id) &&
              p.scheduledAt.getTime() >= from &&
              p.scheduledAt.getTime() <= to,
          ) ?? null
        );
      },
    },
    syncDocument: { findMany: async () => [] },
  } as unknown as PrismaService;

  const hunt = {
    applications: async () =>
      options.applications.map((application) => ({ application, job: JOB })),
  } as unknown as HuntViewsService;

  const prepService = {
    create: async (
      _userId: string,
      input: Record<string, unknown>,
      opts: { jdSource?: string },
    ) => {
      const id = `p${preps.length + 1}`;
      created.push({ ...input, jdSource: opts.jdSource });
      preps.push({
        id,
        userId: 'u1',
        company: input.company as string,
        scheduledAt: new Date(input.scheduledAt as string),
        jobDescription: (input.jobDescription as string) ?? null,
        jdSource: opts.jdSource ?? null,
        answered: false,
      });
      return { id };
    },
    update: async (
      _userId: string,
      id: string,
      change: Record<string, unknown>,
      opts: { jdSource?: string },
    ) => {
      updated.push({ id, change, jdSource: opts.jdSource });
      return { id };
    },
  } as unknown as InterviewPrepService;

  const cv = { fromProfile: async () => 'My CV' } as unknown as CvService;
  const sync = { onChange: () => () => undefined } as unknown as SyncService;
  const service = new AutoPrepService(prisma, sync, hunt, prepService, cv);
  return { service, created, updated, links, preps };
}

const interview = (id: string, at: string) => ({ id, scheduledAt: at, round: 'Technical R1' });

describe('the job description for an interview', () => {
  it("is the invite email's when it had one, otherwise the job's", () => {
    const application = {
      replies: [
        { kind: 'INTERVIEW', jobDescription: 'Old JD', foundAt: '2026-12-01T00:00:00Z' },
        { kind: 'INTERVIEW', jobDescription: 'New JD', foundAt: '2026-12-20T00:00:00Z' },
        { kind: 'ACKNOWLEDGEMENT', jobDescription: 'Not this', foundAt: '2026-12-21T00:00:00Z' },
      ],
    };
    expect(interviewJd(application, JOB)).toEqual({ text: 'New JD', source: 'email' });

    const fromJob = interviewJd({ replies: [] }, JOB)!;
    expect(fromJob.source).toBe('application');
    expect(fromJob.text).toContain('Build MERN apps with AI features.');
    expect(fromJob.text).toContain('Responsibilities:\n- Build APIs');
    expect(fromJob.text).toContain('Skills: React, Node.js');

    expect(interviewJd({}, { company: 'Acme', skills: ['Go'] })).toBeNull();
  });
});

describe('automatic interview preps', () => {
  it('makes one prep per upcoming interview, with the CV and the description', async () => {
    const { service, created, links } = setup({
      applications: [
        {
          id: 'a1',
          jobId: 'j1',
          interviews: [interview('i1', inDays(2)), interview('old', inDays(-3))],
        },
      ],
    });
    await service.sweep('u1');
    await service.sweep('u1');

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      company: 'Gravity Engineering Services',
      role: 'Senior Full Stack Developer',
      resume: { text: 'My CV', source: 'profile' },
      jdSource: 'application',
    });
    expect(links).toEqual([{ userId: 'u1', applicationId: 'a1', interviewId: 'i1', prepId: 'p1' }]);
  });

  it('takes a prep made by hand for the same company and time as that interview', async () => {
    const at = inDays(2);
    const { service, created, links } = setup({
      applications: [{ id: 'a1', jobId: 'j1', interviews: [interview('i1', at)] }],
      preps: [
        {
          id: 'mine',
          userId: 'u1',
          company: 'Gravity Engineering Services',
          scheduledAt: new Date(at),
          jobDescription: 'Typed by me',
          jdSource: null,
          answered: true,
        },
      ],
    });
    await service.sweep('u1');
    expect(created).toHaveLength(0);
    expect(links[0]).toMatchObject({ interviewId: 'i1', prepId: 'mine' });
  });

  it('never makes again a prep the user deleted', async () => {
    const { service, created, links } = setup({
      applications: [{ id: 'a1', jobId: 'j1', interviews: [interview('i1', inDays(2))] }],
    });
    links.push({ userId: 'u1', applicationId: 'a1', interviewId: 'i1', prepId: null });
    await service.sweep('u1');
    expect(created).toHaveLength(0);
  });

  it("moves the prep with its interview, and takes the invite email's description", async () => {
    const application = {
      id: 'a1',
      jobId: 'j1',
      interviews: [interview('i1', inDays(2))],
      replies: [] as Record<string, unknown>[],
    };
    const { service, updated } = setup({ applications: [application] });
    await service.sweep('u1');

    const later = inDays(3);
    application.interviews[0] = interview('i1', later);
    application.replies.push({ kind: 'INTERVIEW', jobDescription: 'The full JD from the email' });
    await service.sweep('u1');

    expect(updated).toEqual([
      {
        id: 'p1',
        change: { scheduledAt: later, jobDescription: 'The full JD from the email' },
        jdSource: 'email',
      },
    ]);
  });
});
