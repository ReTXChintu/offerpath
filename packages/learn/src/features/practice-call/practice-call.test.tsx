import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../../__tests__/harness';
import type { RequestOptions } from '../../lib/api';
import { fakeConnector } from '../../lib/live/fakes';
import {
  CONSENT_REMINDER,
  takeCallAutoStart,
  type PracticeCallSummary,
  type PracticeCallView,
} from '../../lib/practice-call';
import { FakeCallAudio } from '../../lib/practice-call/audio';

import { PracticeCallDepsProvider } from './deps';
import { PracticeCallList } from './PracticeCallList';
import { PracticeCallPage } from './PracticeCallPage';

const ended: PracticeCallView = {
  id: 'c1',
  prepId: 'p1',
  title: 'Frontend Developer at Acme',
  status: 'ENDED',
  startedAt: '2026-12-24T10:00:00.000Z',
  endedAt: '2026-12-24T10:30:00.000Z',
  exchanges: [
    {
      id: 'x1',
      order: 0,
      question: 'What is a closure?',
      answer: 'A function that keeps its scope.',
      score: 5,
      topic: 'JavaScript',
      corrections: [
        {
          quote: 'keeps its scope',
          problem: 'Which scope?',
          better: 'It keeps its lexical scope.',
        },
      ],
      feedback: {
        covered: ['scope'],
        missed: ['an example'],
        mistakes: [],
        feedback: 'Add an example.',
      },
      improvedAnswer: 'A closure is a function that keeps its lexical scope, like a counter.',
      prepQuestionId: null,
      createdAt: '2026-12-24T10:02:00.000Z',
    },
    {
      id: 'x2',
      order: 1,
      question: 'Have you used Kafka?',
      answer: '',
      score: null,
      topic: 'Kafka',
      corrections: [],
      feedback: {
        covered: [],
        missed: [],
        mistakes: [],
        feedback: null,
        keyPoints: ['topics and partitions'],
      },
      improvedAnswer: "I haven't used Kafka yet; here is how I'd approach it.",
      prepQuestionId: null,
      createdAt: '2026-12-24T10:05:00.000Z',
    },
  ],
  summary: {
    answered: 1,
    unanswered: 1,
    averageScore: 5,
    weakestTopics: [{ topic: 'JavaScript', averageScore: 5, questions: 1 }],
  },
  reviewPending: false,
  reviewIncomplete: false,
};

const summaries: PracticeCallSummary[] = [
  {
    id: 'c1',
    prepId: 'p1',
    title: 'Frontend Developer at Acme',
    status: 'ENDED',
    startedAt: '2026-12-24T10:00:00.000Z',
    endedAt: '2026-12-24T10:30:00.000Z',
    questions: 2,
    answered: 1,
    averageScore: 5,
  },
];

function routes(extra: Record<string, (options?: RequestOptions) => unknown> = {}): RequestMock {
  return vi.fn(async (path: string, options?: RequestOptions) => {
    const key = `${options?.method ?? 'GET'} ${path}`;
    if (extra[key]) return extra[key]!(options);
    switch (key) {
      case 'GET /practice-calls':
        return { calls: summaries };
      case 'GET /practice-calls/ready':
        return { ready: true, reason: null };
      case 'GET /interview-preps':
        return { preps: [] };
      case 'GET /practice-calls/c1':
        return ended;
      default:
        throw new Error(`Unexpected ${key}`);
    }
  });
}

describe('Practice call pages', () => {
  it('sets up a call on the desktop: headphones, the consent reminder, Start', async () => {
    const audio = new FakeCallAudio();
    const request = routes({
      'POST /practice-calls': () => ({ ...ended, id: 'c9', status: 'ACTIVE', exchanges: [] }),
    });
    const { navigator } = renderLearn(
      <PracticeCallDepsProvider deps={{ audio, connect: fakeConnector() }}>
        <PracticeCallList />
      </PracticeCallDepsProvider>,
      { request, surface: 'desktop' },
    );
    expect(await screen.findByText('Wear headphones')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(CONSENT_REMINDER))).toBeInTheDocument();
    expect(await screen.findByText('Frontend Developer at Acme')).toBeInTheDocument();
    const start = screen.getByRole('button', { name: 'Start' });
    await waitFor(() => expect(start).toBeEnabled());
    await userEvent.click(start);
    await waitFor(() =>
      expect(navigator.navigate).toHaveBeenCalledWith('/practice-call/c9', undefined),
    );
    expect(takeCallAutoStart('c9')).toBe(true);
  });

  it('says where it listens in the web app, and still lists past calls', async () => {
    renderLearn(<PracticeCallList />, { request: routes() });
    expect(
      await screen.findByText(/listens in the Offerpath desktop app on Windows/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
    expect(await screen.findByText('Frontend Developer at Acme')).toBeInTheDocument();
  });

  it('says Windows only on other systems', async () => {
    const audio = new FakeCallAudio();
    audio.unsupported = 'Practice call needs Windows for now.';
    renderLearn(
      <PracticeCallDepsProvider deps={{ audio, connect: fakeConnector() }}>
        <PracticeCallList />
      </PracticeCallDepsProvider>,
      { request: routes(), surface: 'desktop' },
    );
    expect(await screen.findByText(/Practice call needs Windows for now/)).toBeInTheDocument();
  });

  it("reviews an ended call: the user's answer first, and the stronger answer only after the call", async () => {
    const request = routes({
      'POST /practice-calls/c1/exchanges/x1/add-to-prep': () => ({
        ...ended.exchanges[0],
        prepQuestionId: 'q1',
      }),
    });
    renderLearn(<PracticeCallPage callId="c1" />, { request });
    // The same report shape as every way to practise.
    const first = (await screen.findByText('What is a closure?')).closest('article') as HTMLElement;
    const text = first.textContent ?? '';
    expect(text.indexOf('A function that keeps its scope.')).toBeLessThan(
      text.indexOf('It keeps its lexical scope.'),
    );
    expect(within(first).getByText('5/10')).toBeInTheDocument();
    const second = screen.getByText('Have you used Kafka?').closest('article') as HTMLElement;
    expect(within(second).getByText('You didn’t answer this.')).toBeInTheDocument();
    // Even after the call, the stronger answer waits behind a button.
    expect(within(second).queryByText(/I haven't used Kafka yet/)).toBeNull();
    await userEvent.click(within(second).getByRole('button', { name: 'Show a stronger answer' }));
    expect(within(second).getByText(/I haven't used Kafka yet/)).toBeInTheDocument();
    expect(screen.getByLabelText('Weakest topics')).toHaveTextContent('JavaScript');
    await userEvent.click(within(first).getByRole('button', { name: 'Add to the prep' }));
    expect(
      await within(first).findByText("Added to the prep's practice questions."),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith(
      '/practice-calls/c1/exchanges/x1/add-to-prep',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('shows the consent reminder and two level meters during a call, and no card before an answer', async () => {
    const audio = new FakeCallAudio();
    const active = { ...ended, status: 'ACTIVE' as const, exchanges: [] };
    renderLearn(
      <PracticeCallDepsProvider deps={{ audio, connect: fakeConnector() }}>
        <PracticeCallPage callId="c1" />
      </PracticeCallDepsProvider>,
      { request: routes({ 'GET /practice-calls/c1': () => active }), surface: 'desktop' },
    );
    expect(await screen.findByText(CONSENT_REMINDER)).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Friend level' })).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'You level' })).toBeInTheDocument();
    expect(
      screen.getByText(/Nothing shows for a question until you've answered it/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End' })).toBeInTheDocument();
  });
});
