import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../../__tests__/harness';
import type { RequestOptions } from '../../lib/api';
import { FakeCallAudio } from '../../lib/practice-call/audio';
import { PracticeCallDepsProvider } from '../practice-call/deps';
import { VoiceInterviewDepsProvider } from '../voice-interview/deps';

import { mergePastPractice, PracticeHub } from './PracticeHub';
import { hubSearch, PRACTICE_REDIRECTS } from './routes';

const readyPrep = {
  id: 'p1',
  status: 'READY',
  role: 'Frontend Developer',
  company: 'Acme',
  technologies: ['React'],
  mockInterviews: [],
};

const ROOM_READY = { ready: true, reasons: [], openai: true, publicUrl: true, turn: false };

function api(over: Record<string, unknown> = {}): RequestMock {
  return vi.fn(async (path: string, options?: RequestOptions) => {
    if (path in over) return over[path];
    if (path === '/interview-preps') return { preps: [readyPrep] };
    if (path === '/mock-interviews') {
      return {
        interviews: [
          {
            id: 'm1',
            prepId: 'p1',
            prepTitle: 'Frontend Developer at Acme',
            mode: 'VOICE',
            status: 'COMPLETED',
            stage: 'WRAP_UP',
            overallScore: 7.5,
            verdict: 'HIRE',
            answered: 9,
            startedAt: '2026-12-24T09:00:00.000Z',
            endedAt: '2026-12-24T09:40:00.000Z',
          },
        ],
      };
    }
    if (path === '/practice-calls') {
      return {
        calls: [
          {
            id: 'c1',
            prepId: null,
            title: 'Call with Ravi',
            status: 'ENDED',
            startedAt: '2026-12-24T11:00:00.000Z',
            endedAt: null,
            questions: 6,
            answered: 5,
            averageScore: 6,
          },
        ],
      };
    }
    if (path === '/live-practice') {
      return {
        sessions: [
          {
            id: 'l1',
            prepId: null,
            title: 'Live practice',
            status: 'ENDED',
            exchanges: 4,
            createdAt: '2026-12-23T08:00:00.000Z',
            endedAt: null,
          },
        ],
      };
    }
    if (path === '/interview-preps/speech') return { available: true };
    if (path === '/practice-rooms') return { rooms: [] };
    if (path === '/practice-rooms/ready') return ROOM_READY;
    if (path === '/practice-calls/ready') return { ready: true, reason: null };
    if (path === '/live-practice/ready') return { ready: true, reason: null };
    if (path === '/live-practice/voice') return null;
    if (path === '/interview-preps/p1/mock-interviews' && options?.method === 'POST') {
      return { id: 'm7', prepId: 'p1', mode: 'VOICE', turns: [], stages: [] };
    }
    throw new Error(`Unexpected ${options?.method ?? 'GET'} ${path}`);
  });
}

const media = { canUseMedia: () => true, visionWasm: null };

function renderHub(
  props: Parameters<typeof PracticeHub>[0] = {},
  request: RequestMock = api(),
  surface: 'web' | 'desktop' = 'desktop',
  practiceRoom?: boolean,
) {
  if (practiceRoom !== undefined) props = { ...props, practiceRoom };
  return renderLearn(
    <VoiceInterviewDepsProvider deps={media}>
      <PracticeCallDepsProvider deps={{ audio: new FakeCallAudio() }}>
        <PracticeHub {...props} />
      </PracticeCallDepsProvider>
    </VoiceInterviewDepsProvider>,
    { request, surface },
  );
}

describe('Practice hub', () => {
  it('asks two questions: who asks (four ways, each saying what it needs) and how long', async () => {
    renderHub();
    const who = await screen.findByRole('group', { name: 'Who asks the questions' });
    const cards = within(who).getAllByRole('button');
    expect(cards.map((c) => c.querySelector('strong')?.textContent)).toEqual([
      'Offerpath AI',
      'A WhatsApp or Teams call',
      'A friend, by link',
      'The same room',
    ]);
    expect(cards[0]).toHaveTextContent('microphone, camera, your OpenAI key');
    expect(cards[1]).toHaveTextContent('feedback after each of your answers, never before');
    expect(cards[0]).toHaveAttribute('aria-pressed', 'false');
    const length = screen.getByRole('radiogroup', { name: 'How long' });
    expect(within(length).getByRole('radio', { name: '15 min' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(
      screen.getByText(/Every way ends with the same report, and answers under 6 go to Review/),
    ).toBeInTheDocument();
  });

  it('passes the length to the voice interview as its number of questions', async () => {
    const user = userEvent.setup();
    const { request, navigator } = renderHub({ initialPrepId: 'p1' });
    await user.click(await screen.findByRole('radio', { name: '5 min' }));
    expect(navigator.navigate).toHaveBeenLastCalledWith(
      '/interviews/practice?prepId=p1&minutes=5',
      { replace: true },
    );
    await user.click(screen.getByRole('button', { name: /Offerpath AI/ }));
    expect(navigator.navigate).toHaveBeenLastCalledWith(
      '/interviews/practice?prepId=p1&with=ai&minutes=5',
      { replace: true },
    );
    expect(screen.getByText(/About 5 questions/)).toBeInTheDocument();
    expect(screen.getByText(/Your video never leaves this computer/)).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /Feedback after each answer/ }));
    await user.click(screen.getByRole('button', { name: 'Start the voice interview' }));
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/interview-preps/p1/mock-interviews', {
        method: 'POST',
        body: {
          mode: 'VOICE',
          options: {
            feedbackAfterEach: true,
            nudges: false,
            naturalVoice: false,
            camera: true,
            recording: false,
            minutes: 5,
          },
        },
      }),
    );
    await waitFor(() =>
      expect(navigator.navigate).toHaveBeenCalledWith('/mock-interview/m7', undefined),
    );
  });

  it('keeps the choices from the address', async () => {
    renderHub({ initialPrepId: 'p1', initialWith: 'ai', initialMinutes: '30' });
    expect(await screen.findByRole('button', { name: /Offerpath AI/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('radio', { name: '30 min' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText(/The full interview/)).toBeInTheDocument();
  });

  it('lists the ready preps under "Questions from"', async () => {
    renderHub();
    const picker = await screen.findByRole('combobox', { name: 'Interview prep' });
    await waitFor(() =>
      expect(
        within(picker).getByRole('option', { name: 'Acme · Frontend Developer' }),
      ).toBeInTheDocument(),
    );
    expect(within(picker).getByRole('option', { name: /General practice/ })).toBeInTheDocument();
  });

  it('asks for a prep before the AI interview', async () => {
    const user = userEvent.setup();
    renderHub();
    await user.click(await screen.findByRole('button', { name: /Offerpath AI/ }));
    expect(screen.getByText('Pick an interview prep above')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start the voice interview' })).toBeNull();
  });

  it('marks "A friend, by link" as needing the HTTPS address while the server has none', async () => {
    renderHub(
      {},
      api({ '/practice-rooms/ready': { ...ROOM_READY, publicUrl: false } }),
      'desktop',
      true,
    );
    const link = await screen.findByRole('button', { name: /A friend, by link/ });
    await waitFor(() => expect(link).toHaveTextContent('Needs the HTTPS address'));
    expect(link).toBeDisabled();
  });

  it('says the link is coming when this app has no practice room yet', async () => {
    renderHub();
    const link = await screen.findByRole('button', { name: /A friend, by link/ });
    expect(link).toHaveTextContent('Coming in the next update');
    expect(link).toBeDisabled();
  });

  it('opens the practice room when the server has its HTTPS address', async () => {
    const user = userEvent.setup();
    const { navigator } = renderHub({ initialPrepId: 'p1', practiceRoom: true });
    const link = await screen.findByRole('button', { name: /A friend, by link/ });
    await waitFor(() => expect(link).toBeEnabled());
    expect(link).not.toHaveTextContent('Needs the HTTPS address');
    await user.click(link);
    // With a prep: the room for that prep opens from here, and past rooms are a link away.
    expect(
      screen.getByRole('button', { name: 'Practise with a friend (room)' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Past rooms' })).toBeInTheDocument();
    expect(screen.getByText(/about 8 questions in 15/)).toBeInTheDocument();
    expect(navigator.navigate).not.toHaveBeenCalledWith('/practice-room', undefined);
  });

  it('without a prep, goes to the practice room page to open one', async () => {
    const user = userEvent.setup();
    const { navigator } = renderHub({ initialWith: 'link', practiceRoom: true });
    await user.click(await screen.findByRole('button', { name: 'Open a room' }));
    expect(navigator.navigate).toHaveBeenCalledWith('/practice-room', undefined);
  });

  it("opens the practice call's own setup, with its hard-rule reminders", async () => {
    renderHub({ initialPrepId: 'p1', initialWith: 'call' });
    expect(await screen.findByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(
      screen.getByText(/Tell your partner this call is transcribed by AI/),
    ).toBeInTheDocument();
    expect(screen.getByText(/never an answer before\s+you speak/)).toBeInTheDocument();
    // The hub's prep is used: the call's own picker isn't shown again.
    expect(screen.getAllByRole('combobox', { name: 'Interview prep' })).toHaveLength(1);
  });

  it('opens the same-room setup and starts a session on the prep', async () => {
    const user = userEvent.setup();
    const request = api({
      '/live-practice': { sessions: [] },
    });
    const calls: unknown[] = [];
    const wrapped: RequestMock = vi.fn(async (path, options) => {
      if (path === '/live-practice' && options?.method === 'POST') {
        calls.push(options.body);
        return {
          id: 'l9',
          status: 'ACTIVE',
          title: 'Live practice',
          exchanges: [],
          technologies: [],
        };
      }
      return request(path, options);
    });
    renderHub({ initialPrepId: 'p1', initialWith: 'room' }, wrapped);
    expect(await screen.findByText('Your voice')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(calls).toEqual([{ prepId: 'p1' }]));
  });

  it('lists recent reports of every kind, newest first, with who asked, date and score', async () => {
    renderHub();
    const table = await screen.findByRole('table', { name: 'Past practice' });
    await waitFor(() => expect(within(table).getAllByRole('link')).toHaveLength(3));
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('link').getAttribute('href'))).toEqual([
      '#/practice-call/c1',
      '#/mock-interview/m1',
      '#/live-practice/l1',
    ]);
    expect(rows[0]).toHaveTextContent('WhatsApp or Teams call');
    expect(rows[0]).toHaveTextContent('6/10');
    expect(rows[1]).toHaveTextContent('AI · voice');
    expect(rows[1]).toHaveTextContent('7.5/10');
    expect(rows[2]).toHaveTextContent('Same room');
    expect(rows[2]).toHaveTextContent('No score');
  });
});

describe('mergePastPractice', () => {
  it('puts every kind in one list, newest first', () => {
    const items = mergePastPractice({
      interviews: [
        {
          id: 'm1',
          mode: 'TEXT',
          prepTitle: 'A',
          startedAt: '2026-12-02',
          overallScore: null,
          answered: 2,
          status: 'IN_PROGRESS',
        },
      ],
      calls: [
        {
          id: 'c1',
          title: 'B',
          startedAt: '2026-12-03',
          averageScore: 7,
          answered: 1,
          questions: 2,
        },
      ],
      rooms: [{ id: 'r1', title: 'C', createdAt: '2026-12-01', exchanges: 1 }],
    });
    expect(items.map((i) => [i.kind, i.detail])).toEqual([
      ['call', '1/2 answered'],
      ['ai-typed', 'In progress · 2 answered'],
      ['room', '1 question'],
    ]);
  });
});

describe('old entry points', () => {
  it('open the hub with their choice, keeping a prep', () => {
    expect(PRACTICE_REDIRECTS).toEqual({ '/live-practice': 'room', '/practice-call': 'call' });
    expect(hubSearch('call', {})).toEqual({ with: 'call' });
    expect(hubSearch('room', { prepId: 'p1', other: 1 })).toEqual({ with: 'room', prepId: 'p1' });
  });
});
