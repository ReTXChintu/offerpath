import type { ReviewCardView, ReviewQueueView } from '@offerpath/playgrounds';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../../__tests__/harness';

import { ReviewPage } from './ReviewPage';

const NOW = Date.now();
const DAY = 86_400_000;

const card = (over: Partial<ReviewCardView> & { id: string }): ReviewCardView => ({
  source: 'prep',
  pluginId: '@prep',
  stepId: over.id,
  reason: 'LOW_SCORE',
  dueAt: new Date(NOW - DAY).toISOString(),
  easeFactor: 2.5,
  repetitions: 1,
  intervalDays: 1,
  lapses: 0,
  hasVariant: false,
  card: null,
  createdAt: new Date(NOW - 2 * DAY).toISOString(),
  ...over,
});

const MOCK = card({
  id: 'c-mock',
  source: 'mock',
  pluginId: '@mock',
  reason: 'CORRECTION',
  card: {
    title: 'Cache stampede',
    prompt: 'A hot cache key expires and 1,000 requests miss at once. What goes wrong?',
    // An AI text that tries to hand over code: the page guards it again.
    answer:
      'They all hit the database together. Let one request rebuild the key.\n```js\nawait lock.acquire(key)\n```',
    said: 'The cache always has the right data.',
    note: 'Name the stampede and the lock.',
    sourceLabel: 'From your mock · Gravity · 3/10',
    prepId: 'gravity',
    link: { kind: 'mock', interviewId: 'm1' },
    // A plugin lesson teaches the topic: extra context on the card.
    lesson: {
      pluginId: 'sql',
      lessonId: 'indexes',
      stepId: 'explain-basics',
      name: 'SQL · Indexes',
    },
  },
});
const STEP = card({
  id: 'c-step',
  source: 'plugin',
  pluginId: 'sql',
  stepId: 'windows/top-n-per-group',
  reason: 'HINT',
});
const RECALL = card({
  id: 'c-recall',
  source: 'recall',
  pluginId: '@recall',
  reason: 'RECALL',
  card: {
    title: 'Closures',
    prompt: 'What does a closure keep?',
    options: ['A copy of the values', 'A reference to its scope'],
    correctIndex: 1,
    explanation: 'It keeps the scope itself.',
    sourceLabel: 'From Recall · JavaScript',
  },
});
const LATER = card({
  id: 'c-later',
  dueAt: new Date(NOW + 3 * DAY).toISOString(),
  card: { title: '409 vs 422', prompt: 'When 409, when 422?', sourceLabel: 'From the prep' },
});

function queue(cards: ReviewCardView[]): ReviewQueueView {
  const due = cards.filter((c) => new Date(c.dueAt).getTime() <= NOW);
  const bySource = { plugin: 0, prep: 0, mock: 0, explain: 0, practice: 0, recall: 0 };
  for (const c of due) bySource[c.source]++;
  return { cards, due: due.length, bySource };
}

function routes(cards: ReviewCardView[]): RequestMock {
  const request: RequestMock = vi.fn();
  request.mockImplementation(async (path: string, options?: { body?: unknown }) => {
    if (path === '/review/queue') return queue(cards);
    if (path.endsWith('/grade')) {
      const body = options?.body as { grade?: string; choice?: number };
      if (body.choice !== undefined)
        return {
          card: null,
          graduated: false,
          nextDueAt: null,
          correct: body.choice === 1,
          correctIndex: 1,
        };
      return { card: null, graduated: false, nextDueAt: new Date(NOW + DAY).toISOString() };
    }
    if (path.startsWith('/playgrounds/summary')) return null;
    if (path === '/interview-preps') return { preps: [] };
    return null;
  });
  return request;
}

describe('the Review queue', () => {
  it('shows every source in one queue, and grades a card with SM-2 after the answer', async () => {
    const user = userEvent.setup();
    const request = routes([MOCK, STEP, RECALL, LATER]);
    renderLearn(<ReviewPage />, { request });

    expect(await screen.findByRole('heading', { name: 'Review' })).toBeInTheDocument();
    await screen.findByRole('article', { name: 'Review card 1 of 3' });
    const sources = screen.getByRole('list', { name: 'Due by source' });
    expect(within(sources).getByText('Mock interviews').nextSibling).toHaveTextContent('1');
    expect(within(sources).getByText('Lessons').nextSibling).toHaveTextContent('1');
    expect(within(sources).getByText('Recall').nextSibling).toHaveTextContent('1');
    // Not due yet: listed under "Coming back".
    const later = screen.getByRole('list', { name: 'Coming back later' });
    expect(within(later).getByText('409 vs 422')).toBeInTheDocument();
    expect(within(later).getByText('in 3 days')).toBeInTheDocument();

    // The first card: its source, then the question, the answer hidden until asked.
    const first = await screen.findByRole('article', { name: 'Review card 1 of 3' });
    expect(within(first).getByText('From your mock · Gravity · 3/10')).toBeInTheDocument();
    expect(within(first).getByRole('heading', { name: 'Cache stampede' })).toBeInTheDocument();
    expect(within(first).queryByText(/They all hit the database/)).toBeNull();
    expect(within(first).getByRole('link', { name: 'Open the mock report' })).toHaveAttribute(
      'href',
      '#/mock-interview/m1',
    );
    expect(
      within(first).getByRole('link', { name: 'Practise it in Learn: SQL · Indexes' }),
    ).toHaveAttribute('href', '#/learn/sql/indexes/explain-basics');
    await user.click(within(first).getByRole('button', { name: 'Show the answer' }));
    const answer = within(first).getByRole('region', { name: 'Answer' });
    expect(answer).toHaveTextContent('They all hit the database together.');
    // The tutor policy: no code in an AI text in Learn.
    expect(answer).not.toHaveTextContent('lock.acquire');
    expect(answer).toHaveTextContent('What you said then: “The cache always has the right data.”');

    // SM-2 says when each grade brings it back.
    await user.click(within(first).getByRole('button', { name: 'Got it · in 6 days' }));
    expect(request).toHaveBeenCalledWith('/review/cards/c-mock/grade', {
      method: 'POST',
      body: { grade: 'got-it' },
    });
    expect(await screen.findByRole('article', { name: 'Review card 2 of 3' })).toBeInTheDocument();
  });

  it('a lesson step opens the step to do again; it is graded by passing it', async () => {
    const user = userEvent.setup();
    const { navigator } = renderLearn(<ReviewPage />, { request: routes([STEP]) });
    const step = await screen.findByRole('article', { name: 'Review card 1 of 1' });
    expect(within(step).getByText(/you used a hint/)).toBeInTheDocument();
    expect(within(step).queryByRole('button', { name: /Got it/ })).toBeNull();
    await user.click(within(step).getByRole('button', { name: 'Do the step again' }));
    expect(navigator.navigate).toHaveBeenCalledWith(
      expect.stringMatching(/^\/learn\/sql\/windows\//),
      undefined,
    );
  });

  it('an old Recall card with choices grades itself', async () => {
    const user = userEvent.setup();
    const request = routes([RECALL]);
    renderLearn(<ReviewPage />, { request });
    const recall = await screen.findByRole('article', { name: 'Review card 1 of 1' });
    expect(within(recall).getByText('From Recall · JavaScript')).toBeInTheDocument();
    await user.click(within(recall).getByRole('button', { name: 'A reference to its scope' }));
    expect(request).toHaveBeenCalledWith('/review/cards/c-recall/grade', {
      method: 'POST',
      body: { choice: 1 },
    });
    expect(await within(recall).findByText('Right.')).toBeInTheDocument();
    expect(within(recall).getByText('It keeps the scope itself.')).toBeInTheDocument();
    await user.click(within(recall).getByRole('button', { name: 'Next card' }));
    expect(await screen.findByText('Reviews done')).toBeInTheDocument();
    expect(screen.getByText(/1 of 1 got it/)).toBeInTheDocument();
  });

  it('a recall question shows the code it asks about, as a code block', async () => {
    const user = userEvent.setup();
    const withCode = card({
      ...RECALL,
      card: {
        ...RECALL.card!,
        prompt:
          'Consider this:\n\n```js\nvar fns = [];\nfor (var i = 0; i < 3; i++) fns.push(() => i);\n```\n\nWhat does `fns[0]()` return?',
        options: ['`0`', '`3`'],
        explanation: 'Every function shares one `var i = 0` binding.',
      },
    });
    renderLearn(<ReviewPage />, { request: routes([withCode]) });
    const recall = await screen.findByRole('article', { name: 'Review card 1 of 1' });
    expect(recall.querySelector('.code-block')).toHaveTextContent('for (var i = 0; i < 3; i++)');
    expect(recall).not.toHaveTextContent('```');
    expect(recall).not.toHaveTextContent('was removed');
    await user.click(within(recall).getByRole('button', { name: '3' }));
    expect(await within(recall).findByText('Right.')).toBeInTheDocument();
    expect(recall).toHaveTextContent('Every function shares one var i = 0 binding.');
  });

  it('filters by source, and says where cards come from when nothing is due', async () => {
    const user = userEvent.setup();
    renderLearn(<ReviewPage />, { request: routes([MOCK, RECALL]) });
    await user.click(await screen.findByRole('button', { name: 'Recall · 1' }));
    expect(await screen.findByRole('heading', { name: 'Closures' })).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Review card 1 of 1' })).toBeInTheDocument();
  });

  it('nothing due', async () => {
    renderLearn(<ReviewPage />, { request: routes([LATER]) });
    expect(await screen.findByText('Nothing due for review')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/a prep answer under 6\/10/)).toBeInTheDocument());
  });
});
