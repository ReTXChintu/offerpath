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
) {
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
  it('offers two big choices, each saying what it does and needs', async () => {
    renderHub();
    const group = await screen.findByRole('group', { name: 'How to practise' });
    const ai = within(group).getByRole('button', { name: /With Offerpath AI/ });
    const partner = within(group).getByRole('button', { name: /With a partner/ });
    expect(ai).toHaveTextContent('answer out loud');
    expect(ai).toHaveTextContent('Needs: Microphone, your OpenAI key; a camera for coaching.');
    expect(partner).toHaveTextContent('Needs:');
    expect(ai).toHaveAttribute('aria-pressed', 'false');
  });

  it('starts a voice interview on the chosen prep, with the setup choices', async () => {
    const user = userEvent.setup();
    const { request, navigator } = renderHub({ initialPrepId: 'p1' });
    await user.click(await screen.findByRole('button', { name: /With Offerpath AI/ }));
    expect(navigator.navigate).toHaveBeenCalledWith('/interviews/practice?prepId=p1&with=ai', {
      replace: true,
    });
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
          },
        },
      }),
    );
    await waitFor(() =>
      expect(navigator.navigate).toHaveBeenCalledWith('/mock-interview/m7', undefined),
    );
  });

  it('lists the ready preps in the picker', async () => {
    renderHub();
    const picker = await screen.findByRole('combobox', { name: 'Interview prep' });
    await waitFor(() =>
      expect(
        within(picker).getByRole('option', { name: 'Frontend Developer at Acme' }),
      ).toBeInTheDocument(),
    );
  });

  it('asks for a prep before the AI interview', async () => {
    const user = userEvent.setup();
    renderHub();
    await user.click(await screen.findByRole('button', { name: /With Offerpath AI/ }));
    expect(screen.getByText('Pick an interview prep above')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start the voice interview' })).toBeNull();
  });

  it('shows the partner options, the call link as coming soon', async () => {
    const user = userEvent.setup();
    renderHub();
    await user.click(await screen.findByRole('button', { name: /With a partner/ }));
    const options = screen.getByRole('group', { name: 'Ways to practise with a partner' });
    const call = within(options).getByRole('button', { name: /Monitor a WhatsApp or Teams call/ });
    const link = within(options).getByRole('button', { name: /Send a call link from Offerpath/ });
    const room = within(options).getByRole('button', { name: /In the same room/ });
    expect(call).toHaveTextContent('Needs: Windows, headphones, your OpenAI key.');
    expect(link).toBeDisabled();
    expect(link).toHaveTextContent('Coming in the next update');
    expect(room).toHaveTextContent('Needs: Your OpenAI key');
  });

  it('opens the practice room when this app has it', async () => {
    const user = userEvent.setup();
    const { navigator } = renderHub({
      initialPrepId: 'p1',
      initialWith: 'partner',
      practiceRoom: true,
    });
    const link = await screen.findByRole('button', { name: /Send a call link from Offerpath/ });
    expect(link).toBeEnabled();
    expect(link).not.toHaveTextContent('Coming in the next update');
    await user.click(link);
    // With a prep: the room for that prep opens from here, and past rooms are a link away.
    expect(
      screen.getByRole('button', { name: 'Practise with a friend (room)' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Past rooms' })).toBeInTheDocument();
    expect(navigator.navigate).not.toHaveBeenCalledWith('/practice-room', undefined);
  });

  it('without a prep, goes to the practice room page to open one', async () => {
    const user = userEvent.setup();
    const { navigator } = renderHub({ initialWith: 'partner', practiceRoom: true });
    await user.click(
      await screen.findByRole('button', { name: /Send a call link from Offerpath/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Open a room' }));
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

  it('lists past practice of every kind, newest first, with type, date and score', async () => {
    renderHub();
    const list = await screen.findByRole('list', { name: 'Past practice' });
    await waitFor(() => expect(within(list).getAllByRole('link')).toHaveLength(3));
    const links = within(list).getAllByRole('link');
    expect(links.map((l) => l.getAttribute('href'))).toEqual([
      '#/practice-call/c1',
      '#/mock-interview/m1',
      '#/live-practice/l1',
    ]);
    expect(links[0]).toHaveTextContent('Call with a partner');
    expect(links[0]).toHaveTextContent('6/10');
    expect(links[1]).toHaveTextContent('AI interview · voice');
    expect(links[1]).toHaveTextContent('7.5/10');
    expect(links[2]).toHaveTextContent('Same room');
    expect(links[2]).toHaveTextContent('No score');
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
