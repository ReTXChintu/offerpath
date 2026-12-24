import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../__tests__/harness';

import {
  AssistantButton,
  AssistantProvider,
  pathFor,
  useAssistant,
  useAssistantScreen,
} from './OfferpathAssistant';

/** Offerpath's assistant on every page: asking, acting, opening, and page context. */

const ADDED = [
  {
    id: 'u1',
    role: 'user',
    content: 'Add exponential backoff to my learning today',
    actions: [],
    createdAt: 'x',
  },
  {
    id: 'a1',
    role: 'assistant',
    content: 'Added exponential backoff to today’s learning.',
    actions: [
      {
        type: 'ADD_TO_TODAY',
        ok: true,
        summary: 'Added "Exponential backoff" to today\'s learning (20 min).',
        link: { page: 'today' },
        navigate: false,
      },
    ],
    createdAt: 'y',
  },
];

function Page() {
  useAssistantScreen('Interview prep', 'Q1: How do you retry a failing call?');
  const assistant = useAssistant();
  return (
    <button type="button" onClick={() => assistant?.ask('Teach me idempotency')}>
      Learn it
    </button>
  );
}

function mount(request: RequestMock) {
  return renderLearn(
    <AssistantProvider>
      <AssistantButton />
      <Page />
    </AssistantProvider>,
    { request },
  );
}

describe("Offerpath's assistant", () => {
  it('sends the page with the message, shows the reply and what it did, and opens it', async () => {
    const request = vi.fn(async (path: string, options?: { method?: string; body?: unknown }) => {
      if (path === '/assistant/messages' && options?.method === 'POST') return { messages: ADDED };
      return { messages: [] };
    }) as RequestMock;
    const { navigator } = mount(request);

    fireEvent.click(screen.getByRole('button', { name: /ask offerpath/i }));
    expect(await screen.findByText(/Sees this page: Interview prep/)).toBeInTheDocument();

    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), {
      target: { value: 'Add exponential backoff to my learning today' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText(/Added "Exponential backoff"/)).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/assistant/messages', {
      method: 'POST',
      body: {
        message: 'Add exponential backoff to my learning today',
        page: 'Interview prep',
        screen: 'Q1: How do you retry a failing call?',
      },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    expect(navigator.navigate).toHaveBeenCalledWith('/', undefined);
  });

  it('opens a page itself when asked to, and sends a message asked for elsewhere once', async () => {
    let posts = 0;
    const request = vi.fn(async (_path: string, options?: { method?: string }) => {
      if (options?.method === 'POST') {
        posts += 1;
        return {
          messages: [
            { id: 'u', role: 'user', content: 'Teach me idempotency', actions: [], createdAt: 'x' },
            {
              id: 'a',
              role: 'assistant',
              content: 'Idempotency means doing it twice has the effect of doing it once.',
              actions: [
                {
                  type: 'OPEN_PAGE',
                  ok: true,
                  summary: 'Opened calendar.',
                  link: { page: 'calendar' },
                  navigate: true,
                },
              ],
              createdAt: 'y',
            },
          ],
        };
      }
      return { messages: [] };
    }) as RequestMock;
    const { navigator } = mount(request);

    fireEvent.click(screen.getByRole('button', { name: 'Learn it' }));
    expect(await screen.findByText(/doing it twice/)).toBeInTheDocument();
    await waitFor(() => expect(navigator.navigate).toHaveBeenCalledWith('/calendar', undefined));
    expect(posts).toBe(1);
  });

  it('keeps what was typed when the answer fails', async () => {
    const request = vi.fn(async (_path: string, options?: { method?: string }) => {
      if (options?.method === 'POST') throw new Error('model is busy');
      return { messages: [] };
    }) as RequestMock;
    mount(request);
    fireEvent.click(screen.getByRole('button', { name: /ask offerpath/i }));
    const box = await screen.findByRole('textbox', { name: 'Message' });
    fireEvent.change(box, { target: { value: 'What is jitter?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message' })).toHaveValue('What is jitter?');
  });

  it('maps its page names to the app', () => {
    expect(pathFor({ page: 'interview-prep', id: 'p1' })).toBe('/interview-prep/p1');
    expect(pathFor({ page: 'applications', id: 'a1' })).toBe('/applications/a1');
    expect(pathFor({ page: 'learn-lesson', id: 'sql/windows' })).toBe('/learn/sql/windows');
    expect(pathFor({ page: 'learn-lesson', id: 'graphql' })).toBe('/learn/graphql');
    expect(pathFor({ page: 'jobs' })).toBe('/jobs');
    expect(pathFor({ page: 'nowhere' })).toBe('/');
  });
});
