import type { AddressInfo } from 'node:net';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { type CliJob } from '@offerpath/ai';
import { PrismaClient } from '@offerpath/database';
import request from 'supertest';
import WebSocket from 'ws';

import { AppModule } from '../src/app.module.js';
import { ProblemDetailsFilter } from '../src/common/filters/problem-details.filter.js';

/**
 * Offerpath's assistant against a real database, with a fake desktop
 * answering for Claude: it adds a topic to today's learning, the topic
 * survives a replan, and without a desktop it says so.
 */

const prisma = new PrismaClient();

let app: INestApplication;
let http: ReturnType<typeof request>;
let hubUrl: string;
let accessToken: string;

const user = {
  email: `assistant-${Date.now()}@offerpath.test`,
  password: 'a-long-enough-password',
  displayName: 'Assistant Test',
};
const auth = () => ({ Authorization: `Bearer ${accessToken}` });

const REPLY = {
  reply: "Added salary negotiation to today's learning.",
  actions: [
    {
      type: 'ADD_TO_TODAY',
      topic: 'Salary negotiation',
      minutes: 20,
      note: 'Research the range, anchor high, and practise the conversation.',
    },
  ],
};

const envelope = (data: unknown) =>
  JSON.stringify({
    type: 'result',
    is_error: false,
    structured_output: data,
    usage: { input_tokens: 3, output_tokens: 2 },
  });

async function waitFor<T>(check: () => Promise<T | undefined>, ms = 10_000): Promise<T> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    const value = await check();
    if (value !== undefined) return value;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('timed out');
}

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new ProblemDetailsFilter());
  await app.listen(0, '127.0.0.1');
  hubUrl = `ws://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/v1/hub`;
  http = request(app.getHttpServer());
  accessToken = (await http.post('/api/v1/auth/register').send(user).expect(201)).body.accessToken;
}, 120_000);

afterAll(async () => {
  await prisma.user.deleteMany({ where: { email: user.email } }).catch(() => undefined);
  await prisma.$disconnect();
  await app?.close();
});

describe('the assistant', () => {
  it('without the desktop, says AI is unavailable and keeps nothing', async () => {
    await http
      .post('/api/v1/assistant/messages')
      .set(auth())
      .send({ message: 'What is jitter?' })
      .expect(503);
    const thread = await http.get('/api/v1/assistant/messages').set(auth()).expect(200);
    expect(thread.body.messages).toEqual([]);
  });

  it('adds a topic to today, which stays through a replan', async () => {
    const token = (
      await http
        .post('/api/v1/devices/register')
        .set(auth())
        .send({ name: 'desktop', kind: 'desktop', platform: 'test' })
        .expect(201)
    ).body.deviceToken as string;
    const jobs: CliJob[] = [];
    const desktop = new WebSocket(`${hubUrl}?token=${token}`);
    desktop.on('message', (raw) => {
      const frame = JSON.parse(raw.toString()) as { id: string; type: string; payload?: unknown };
      if (frame.type !== 'ai_job') return;
      const { job } = frame.payload as { job: CliJob };
      jobs.push(job);
      desktop.send(
        JSON.stringify({
          v: 1,
          id: frame.id,
          type: 'ai_job_result',
          payload: { outcome: { stdout: envelope(REPLY), stderr: '', code: 0 } },
        }),
      );
    });
    await new Promise<void>((resolve, reject) => {
      desktop.once('open', () => resolve());
      desktop.once('error', reject);
    });
    desktop.send(
      JSON.stringify({
        v: 1,
        id: 'h',
        type: 'hello',
        payload: { version: '0.1.0', claude: { available: true, detail: null } },
      }),
    );
    try {
      await waitFor(async () =>
        (await http.get('/api/v1/interview-preps/ai').set(auth())).body.source === 'desktop'
          ? true
          : undefined,
      );

      const asked = await http
        .post('/api/v1/assistant/messages')
        .set(auth())
        .send({
          message: 'Add salary negotiation to my learning today',
          page: 'Interview prep',
          screen: 'Q1: retries',
        })
        .expect(200);
      expect(asked.body.messages).toHaveLength(2);
      expect(asked.body.messages[1]).toMatchObject({
        role: 'assistant',
        content: REPLY.reply,
        actions: [
          {
            type: 'ADD_TO_TODAY',
            ok: true,
            summary: 'Added "Salary negotiation" to today\'s learning (20 min).',
            link: { page: 'today' },
          },
        ],
      });
      // Claude was told the time, the page and what it shows.
      expect(jobs[0]!.system).toContain('Now: ');
      expect(jobs[0]!.system).toContain('They are on the page: Interview prep');
      expect(jobs[0]!.system).toContain('Q1: retries');

      const today = (await http.get('/api/v1/routines/today').set(auth()).expect(200)).body;
      const added = today.items.find((i: { title: string }) => i.title === 'Salary negotiation');
      expect(added).toMatchObject({ kind: 'LEARN', minutes: 20, addedBy: 'assistant' });

      const replanned = (await http.post('/api/v1/routines/regenerate').set(auth()).expect(200))
        .body;
      expect(replanned.items.map((i: { title: string }) => i.title)).toContain(
        'Salary negotiation',
      );

      const thread = await http.get('/api/v1/assistant/messages').set(auth()).expect(200);
      expect(thread.body.messages.map((m: { role: string }) => m.role)).toEqual([
        'user',
        'assistant',
      ]);
      await http.delete('/api/v1/assistant/messages').set(auth()).expect(204);
      expect((await http.get('/api/v1/assistant/messages').set(auth())).body.messages).toEqual([]);
    } finally {
      desktop.close();
    }
  });
});
