import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ReviewQueuePage } from '../pages/ReviewQueue';
import type { Application, ApplicationDetail, ApplicationListItem, Job } from '../types';
import {
  agentStatus,
  analysis,
  application,
  job,
  renderHunt,
  resume,
  settings,
  type Handlers,
} from './harness';

const TODAY = new Date().toISOString();

/** A tiny store of applications the fake desktop answers from. */
function store(
  rows: { app?: Partial<Application>; job?: Partial<Job>; match?: number }[],
): Map<string, ApplicationDetail> {
  const m = new Map<string, ApplicationDetail>();
  rows.forEach((r, i) => {
    const id = r.app?.id ?? `app-${i + 1}`;
    const j = job({ id: `job-${i + 1}`, applicationId: id, ...r.job });
    m.set(id, {
      application: application({ id, jobId: j.id, ...r.app }),
      job: j,
      analysis: analysis({ jobId: j.id, matchScore: r.match ?? 80 }),
      resume: resume({ label: `${j.company} CV`, version: 4 }),
      coverLetter: null,
      email: j.applyEmail
        ? { to: j.applyEmail, subject: `Application for ${j.title}`, body: 'Hello.' }
        : null,
    });
  });
  return m;
}

function setStatus(db: Map<string, ApplicationDetail>, id: string, status: Application['status']) {
  const d = db.get(id)!;
  d.application = { ...d.application, status, updatedAt: new Date().toISOString() };
}

function renderQueue(
  db: Map<string, ApplicationDetail>,
  {
    surface,
    undoMs = 0,
    extra = {},
  }: { surface?: 'desktop' | 'web'; undoMs?: number; extra?: Handlers } = {},
) {
  const list = (): ApplicationListItem[] =>
    [...db.values()].map(({ application, job, analysis }) => ({ application, job, analysis }));
  return renderHunt(<ReviewQueuePage surface={surface} undoMs={undoMs} />, {
    list_applications: () => list(),
    get_application: ({ id }) => db.get(id)!,
    get_agent_status: () => agentStatus(),
    get_settings: () => settings(),
    list_answers: () => [],
    approve_application: ({ id }) => {
      setStatus(db, id, 'APPROVED');
      return db.get(id)!.application;
    },
    reject_application: ({ id }) => {
      setStatus(db, id, 'REJECTED');
      return db.get(id)!.application;
    },
    answer_application_questions: ({ id }) => {
      setStatus(db, id, 'APPLYING');
      return db.get(id)!.application;
    },
    read_receipt_image: () => 'data:image/png;base64,AAAA',
    ...extra,
  });
}

const selectedTitle = () =>
  within(screen.getByRole('option', { selected: true })).getByText(/Engineer|Developer/)
    .textContent;

describe('Review queue: the keyboard flow', () => {
  it('orders by match, moves with J/K and approves the selected card with A', async () => {
    const user = userEvent.setup();
    const db = store([
      { job: { company: 'Zeta', title: 'Backend Engineer' }, match: 84 },
      { job: { company: 'Razorpay', title: 'Full Stack Engineer' }, match: 91 },
    ]);
    const { callsTo } = renderQueue(db);

    await screen.findByRole('listbox', { name: 'Applications waiting for you' });
    await waitFor(() => expect(selectedTitle()).toBe('Full Stack Engineer'));
    // The card shows what will be sent.
    expect(await screen.findByText('CV that will be sent')).toBeInTheDocument();
    expect(screen.getByText(/Razorpay CV · v4/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Form answers' })).toBeInTheDocument();
    expect(screen.getByLabelText('Match 91 of 100')).toBeInTheDocument();

    await user.keyboard('j');
    expect(selectedTitle()).toBe('Backend Engineer');
    await user.keyboard('k');
    expect(selectedTitle()).toBe('Full Stack Engineer');

    await user.keyboard('a');
    await waitFor(() => expect(callsTo('approve_application')).toHaveLength(1));
    expect(callsTo('approve_application')[0]).toEqual({ id: 'app-2', applyNow: true });
    expect(callsTo('apply_application')).toHaveLength(0);
    // On to the next card.
    await waitFor(() => expect(selectedTitle()).toBe('Backend Engineer'));
  });

  it('E opens editing and R rejects', async () => {
    const user = userEvent.setup();
    const db = store([{ job: { company: 'Zeta', title: 'Backend Engineer' } }]);
    const { callsTo } = renderQueue(db);
    await screen.findByText('CV that will be sent');

    await user.keyboard('e');
    const card = screen.getByRole('article');
    expect(within(card).getByRole('button', { name: /Done editing/ })).toBeInTheDocument();
    await user.keyboard('e');
    expect(within(card).getByRole('button', { name: 'Edit E' })).toBeInTheDocument();

    await user.keyboard('r');
    await waitFor(() => expect(callsTo('reject_application')).toHaveLength(1));
    expect(callsTo('approve_application')).toHaveLength(0);
  });
});

describe('Review queue: one at a time', () => {
  it('runs one decision at a time; others wait until it settles', async () => {
    const user = userEvent.setup();
    const db = store([
      { job: { company: 'Zeta', title: 'Backend Engineer' }, match: 90 },
      { job: { company: 'Freshworks', title: 'Full Stack Developer' }, match: 80 },
    ]);
    const { callsTo } = renderQueue(db, { undoMs: 1500 });
    await screen.findByText('CV that will be sent');

    await user.keyboard('a');
    // While Zeta's approval waits, nothing else can be decided.
    await user.keyboard('r');
    await user.keyboard('j');
    await user.keyboard('a');
    expect(screen.getByRole('button', { name: /Approve and apply/ })).toBeDisabled();

    expect(callsTo('approve_application')).toHaveLength(0);
    await waitFor(() => expect(callsTo('approve_application')).toHaveLength(1), {
      timeout: 5000,
    });
    expect(callsTo('approve_application')[0]).toEqual({ id: 'app-1', applyNow: true });
    expect(callsTo('reject_application')).toHaveLength(0);
    await new Promise((r) => setTimeout(r, 400));
    expect(callsTo('approve_application')).toHaveLength(1);
  });

  it('Undo keeps it in the queue and nothing is sent', async () => {
    const user = userEvent.setup();
    const db = store([{ job: { company: 'Zeta', title: 'Backend Engineer' } }]);
    const { callsTo } = renderQueue(db, { undoMs: 2000 });
    await screen.findByText('CV that will be sent');

    await user.keyboard('a');
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('Zeta stays in the queue')).toBeInTheDocument();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(callsTo('approve_application')).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Approve and apply/ })).toBeEnabled();
  });
});

describe('Review queue: a new form question', () => {
  it('is asked once, saved to the answers, and the run continues', async () => {
    const user = userEvent.setup();
    const db = store([
      {
        job: { company: 'Freshworks', title: 'Full Stack Developer' },
        app: {
          status: 'WAITING_FOR_USER',
          approvedAt: TODAY,
          answers: [{ question: 'Notice period', answer: '30 days', source: 'KNOWN' }],
          pendingQuestions: [
            {
              id: 'q1',
              question: 'Have you worked with Ruby on Rails?',
              fieldType: 'text',
              options: [],
              required: true,
              context: '',
            },
          ],
        },
      },
    ]);
    const { callsTo } = renderQueue(db);

    expect(await screen.findByText('The form asks something new')).toBeInTheDocument();
    // Every form answer is on the card, the new one marked.
    const table = screen.getByRole('region', { name: 'Form answers' });
    expect(within(table).getByText('30 days')).toBeInTheDocument();
    expect(within(table).getByText('needs you')).toBeInTheDocument();

    const go = screen.getByRole('button', { name: /Save answers and continue/ });
    expect(go).toBeDisabled();
    await user.keyboard('a');
    expect(callsTo('answer_application_questions')).toHaveLength(0);

    await user.type(
      screen.getByLabelText(/Have you worked with Ruby on Rails/),
      'No, REST APIs in Node.js.',
    );
    await user.click(screen.getByRole('button', { name: /Save answers and continue/ }));
    await waitFor(() => expect(callsTo('answer_application_questions')).toHaveLength(1));
    expect(callsTo('answer_application_questions')[0]).toEqual({
      id: 'app-1',
      answers: [
        {
          question: 'Have you worked with Ruby on Rails?',
          answer: 'No, REST APIs in Node.js.',
          source: 'USER',
        },
      ],
      saveForReuse: true,
    });
    // It continues an approved application: no new approval.
    expect(callsTo('approve_application')).toHaveLength(0);
    await waitFor(() =>
      expect(screen.queryByText('The form asks something new')).not.toBeInTheDocument(),
    );
  });
});

describe('Review queue: email applications', () => {
  it('shows the exact email, edits it with E, and approves it as edited', async () => {
    const user = userEvent.setup();
    const db = store([
      { job: { company: 'Acme', title: 'Frontend Engineer', applyEmail: 'jobs@acme.com' } },
    ]);
    const { callsTo } = renderQueue(db);
    expect(await screen.findByText('The email that will be sent')).toBeInTheDocument();
    const subject = screen.getByLabelText('Subject');
    expect(subject).toHaveAttribute('readonly');

    await user.keyboard('e');
    expect(subject).not.toHaveAttribute('readonly');
    await user.clear(subject);
    await user.type(subject, 'Frontend Engineer: Biswajit');
    await user.click(screen.getByRole('button', { name: /Approve and send the email/ }));
    await waitFor(() => expect(callsTo('approve_application')).toHaveLength(1));
    expect(callsTo('approve_application')[0]).toEqual({
      id: 'app-1',
      applyNow: true,
      email: { to: 'jobs@acme.com', subject: 'Frontend Engineer: Biswajit', body: 'Hello.' },
    });
  });

  it('cannot approve an email without a recipient', async () => {
    const user = userEvent.setup();
    const db = store([
      { job: { company: 'Acme', title: 'Frontend Engineer', applyEmail: 'jobs@acme.com' } },
    ]);
    const { callsTo } = renderQueue(db);
    await screen.findByText('The email that will be sent');
    await user.keyboard('e');
    await user.clear(screen.getByLabelText('To'));
    expect(screen.getByRole('alert')).toHaveTextContent('Add one valid recipient address.');
    expect(screen.getByRole('button', { name: /Approve and send the email/ })).toBeDisabled();
    await user.click(document.body);
    await user.keyboard('a');
    expect(callsTo('approve_application')).toHaveLength(0);
  });
});

describe('Review queue: the receipt', () => {
  const sent = () =>
    store([
      { job: { company: 'Zeta', title: 'Backend Engineer' } },
      {
        job: { company: 'Groww', title: 'Full Stack Engineer' },
        app: {
          status: 'APPLIED',
          appliedAt: TODAY,
          updatedAt: TODAY,
          evidence: 'Thank you for applying to Groww',
          evidenceScreenshot: 'C:/data/receipts/app-2.png',
          applicationUrl: 'https://groww.in/careers/apply/1',
        },
      },
    ]);

  it('ends each application in a receipt with the screenshot of the evidence', async () => {
    const user = userEvent.setup();
    const { callsTo } = renderQueue(sent());
    const done = await screen.findByRole('region', { name: 'Done today' });
    await user.click(await within(done).findByRole('button', { name: /Groww/ }));

    const receipt = await screen.findByLabelText('Receipt');
    expect(within(receipt).getByText('Thank you for applying to Groww')).toBeInTheDocument();
    const img = await within(receipt).findByRole('img', {
      name: "Screenshot of Groww's confirmation",
    });
    expect(img).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    expect(callsTo('read_receipt_image')).toEqual([{ path: 'C:/data/receipts/app-2.png' }]);

    await user.click(screen.getByRole('button', { name: 'Back to the queue' }));
    expect(await screen.findByText('CV that will be sent')).toBeInTheDocument();
  });

  it('on the web says the screenshot is on the desktop', async () => {
    const user = userEvent.setup();
    const { callsTo } = renderQueue(sent(), { surface: 'web' });
    const done = await screen.findByRole('region', { name: 'Done today' });
    await user.click(await within(done).findByRole('button', { name: /Groww/ }));
    const receipt = await screen.findByLabelText('Receipt');
    expect(within(receipt).getByText('Thank you for applying to Groww')).toBeInTheDocument();
    expect(within(receipt).getByText('Screenshot on your desktop')).toBeInTheDocument();
    expect(callsTo('read_receipt_image')).toHaveLength(0);
  });
});

describe('Review queue: the web remote', () => {
  it('approves through the same command and shows what only the desktop can do', async () => {
    const user = userEvent.setup();
    const db = store([{ job: { company: 'Zeta', title: 'Backend Engineer' } }]);
    const { callsTo } = renderQueue(db, {
      surface: 'web',
      extra: {
        get_settings: () => {
          throw { code: 'DESKTOP_ONLY', message: 'That can only be done in the desktop app.' };
        },
      },
    });
    await screen.findByText('CV that will be sent');
    expect(screen.getByText('Edit the CV on your desktop')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit the CV' })).not.toBeInTheDocument();
    expect(screen.getByText('Auto-apply rules · view only')).toBeInTheDocument();
    await user.keyboard('a');
    await waitFor(() =>
      expect(callsTo('approve_application')).toEqual([{ id: 'app-1', applyNow: true }]),
    );
  });

  it('says so when the desktop is offline, and the card stays', async () => {
    const user = userEvent.setup();
    const db = store([{ job: { company: 'Zeta', title: 'Backend Engineer' } }]);
    renderQueue(db, {
      surface: 'web',
      extra: {
        approve_application: () => {
          throw {
            code: 'DESKTOP_OFFLINE',
            message: 'Your desktop is offline: AI and job hunting wait for it.',
          };
        },
      },
    });
    await screen.findByText('CV that will be sent');
    await user.keyboard('a');
    expect((await screen.findAllByText(/Your desktop is offline/)).length).toBeGreaterThan(0);
    expect(screen.getByRole('option', { selected: true })).toHaveTextContent('Zeta');
    expect(screen.getByRole('button', { name: /Approve and apply/ })).toBeEnabled();
  });
});

describe('Review queue: approval goes only through the core', () => {
  it('uses only the existing commands, and approves only on A', async () => {
    const user = userEvent.setup();
    const db = store([
      { job: { company: 'Zeta', title: 'Backend Engineer' }, match: 90 },
      { job: { company: 'Acme', title: 'Frontend Engineer', applyEmail: 'jobs@acme.com' } },
    ]);
    const { invoke, callsTo } = renderQueue(db);
    await screen.findByText('CV that will be sent');
    await user.keyboard('j');
    await user.keyboard('e');
    await user.keyboard('e');
    await user.keyboard('k');
    expect(callsTo('approve_application')).toHaveLength(0);
    await user.keyboard('r');
    await waitFor(() => expect(callsTo('reject_application')).toHaveLength(1));
    // On to Acme's email, once its exact email is on the card.
    await waitFor(() => expect(screen.getByLabelText('To')).toHaveValue('jobs@acme.com'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Approve and send the email/ })).toBeEnabled(),
    );
    await user.keyboard('a');
    await waitFor(() => expect(callsTo('approve_application')).toHaveLength(1));

    const allowed = new Set([
      'list_applications',
      'get_application',
      'get_settings',
      'get_agent_status',
      'list_answers',
      'read_receipt_image',
      'approve_application',
      'reject_application',
      'answer_application_questions',
      'update_cover_letter',
    ]);
    const used = new Set(invoke.mock.calls.map(([c]) => c as string));
    for (const c of used) expect(allowed).toContain(c);
    expect(used).not.toContain('apply_application');
    expect(used).not.toContain('set_application_status');
  });

  it('adds no new command that can approve', () => {
    const src = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');
    const approving = (text: string) =>
      [...new Set(text.match(/\b[a-z_]*approv[a-z_]*\b/g) ?? [])].filter((n) => n.includes('_'));
    // The protocol's commands and the hooks' calls: approve_application only.
    expect(approving(src('protocol.ts'))).toEqual(['approve_application']);
    expect(
      [...src('queries.ts').matchAll(/invoke\('([a-z_]+)'/g)]
        .map((m) => m[1]!)
        .filter((c) => /approv/.test(c)),
    ).toEqual(['approve_application']);
    // The queue page itself never invokes a command directly.
    const page = src('pages/ReviewQueue.tsx');
    expect(page).not.toMatch(/useInvoke|invoke\(/);
  });
});
