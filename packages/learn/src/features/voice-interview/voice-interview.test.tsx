import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { renderLearn, type RequestMock } from '../../__tests__/harness';
import type { RequestOptions } from '../../lib/api';
import type { MockInterviewView, MockTurnView } from '../../lib/interview-prep';
import { FakeRecorder, FakeVoice } from '../../lib/voice-interview/fakes';
import type { AnswerDelivery, DeliverySummary } from '../../lib/voice-interview/types';
import { MockInterviewPage } from '../interview-prep/MockInterview';

import { VoiceInterviewDepsProvider, type VoiceInterviewDeps } from './deps';

const turn = (over: Partial<MockTurnView>): MockTurnView => ({
  id: 't0',
  order: 0,
  speaker: 'INTERVIEWER',
  stage: 'INTRO',
  kind: 'OPENING',
  text: 'Hi, thanks for joining. Could you tell me about yourself?',
  code: null,
  codeLanguage: null,
  problem: null,
  language: null,
  assessment: null,
  delivery: null,
  createdAt: '2026-12-24T10:00:00.000Z',
  ...over,
});

const view = (over: Partial<MockInterviewView> = {}): MockInterviewView => ({
  id: 'm1',
  prepId: 'p1',
  mode: 'VOICE',
  options: {
    feedbackAfterEach: false,
    nudges: false,
    naturalVoice: false,
    camera: false,
    recording: false,
  },
  status: 'IN_PROGRESS',
  stage: 'INTRO',
  stages: ['INTRO', 'TECHNICAL', 'CODING', 'WRAP_UP'],
  awaitingReply: false,
  replying: false,
  aiSource: 'desktop',
  turns: [turn({})],
  answered: 0,
  report: null,
  delivery: null,
  overallScore: null,
  error: null,
  startedAt: '2026-12-24T10:00:00.000Z',
  endedAt: null,
  ...over,
});

const fakeStream = {
  getTracks: () => [],
  getAudioTracks: () => [],
  getVideoTracks: () => [],
} as unknown as MediaStream;

function setup(
  interview: MockInterviewView,
  routes: Record<string, (o?: RequestOptions) => unknown> = {},
) {
  const voice = new FakeVoice();
  const recorder = new FakeRecorder();
  const deps: Partial<VoiceInterviewDeps> = {
    canUseMedia: () => true,
    visionWasm: null,
    createSystemVoice: () => voice,
    openMicrophone: async () => fakeStream,
    createRecorder: () => recorder,
  };
  const request: RequestMock = vi.fn(async (path: string, options?: RequestOptions) => {
    const route = routes[`${options?.method ?? 'GET'} ${path}`];
    if (route) return route(options);
    if (path === '/mock-interviews/m1') return interview;
    if (path === '/interview-preps/p1')
      return {
        id: 'p1',
        status: 'READY',
        role: 'Frontend Developer',
        company: 'Acme',
        technologies: ['React'],
        mockInterviews: [],
      };
    if (path === '/interview-preps/ai') return { source: 'desktop' };
    throw new Error(`Unexpected ${options?.method ?? 'GET'} ${path}`);
  });
  const rendered = renderLearn(
    <VoiceInterviewDepsProvider deps={deps}>
      <MockInterviewPage interviewId="m1" />
    </VoiceInterviewDepsProvider>,
    { request, surface: 'desktop' },
  );
  return { ...rendered, voice, recorder };
}

describe('voice mock interview', () => {
  it('speaks the question, listens, and sends the spoken answer with its delivery', async () => {
    const user = userEvent.setup();
    const reply = view({
      answered: 1,
      turns: [
        turn({}),
        turn({
          id: 't1',
          order: 1,
          speaker: 'CANDIDATE',
          kind: 'ANSWER',
          text: 'I build React apps.',
        }),
        turn({ id: 't2', order: 2, kind: 'FOLLOW_UP', text: 'What was the hardest part?' }),
      ],
    });
    const t = setup(view(), {
      'POST /interview-preps/speech/transcribe': () => ({
        text: 'Um, I build React apps, basically.',
      }),
      'POST /mock-interviews/m1/answer': () => reply,
    });

    await user.click(await screen.findByRole('button', { name: 'Start the interview' }));
    await waitFor(() => expect(t.voice.said[0]).toContain('tell me about yourself'));
    expect(screen.getByLabelText('Captions')).toHaveTextContent(
      'Could you tell me about yourself?',
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Done answering' })).toBeEnabled(),
    );

    act(() => {
      t.recorder.level(0.3);
      t.recorder.level(0.3);
    });
    await user.click(screen.getByRole('button', { name: 'Done answering' }));

    await waitFor(() =>
      expect(t.request).toHaveBeenCalledWith(
        '/mock-interviews/m1/answer',
        expect.objectContaining({ method: 'POST' }),
      ),
    );
    const transcribe = t.request.mock.calls.find(
      ([p]) => p === '/interview-preps/speech/transcribe',
    )!;
    expect((transcribe[1]!.body as { context: string }).context).toContain(
      'Could you tell me about yourself?',
    );
    const body = t.request.mock.calls.find(([p]) => p === '/mock-interviews/m1/answer')![1]!
      .body as {
      text: string;
      delivery: AnswerDelivery;
    };
    expect(body.text).toBe('Um, I build React apps, basically.');
    expect(body.delivery).toMatchObject({
      words: 6,
      fillerCount: 2,
      fillers: { um: 1, basically: 1 },
      camera: null,
    });
    // The reply is spoken next.
    await waitFor(() => expect(t.voice.said).toContain('What was the hardest part?'));
  });

  it('shows no judgement during the interview unless asked for', async () => {
    const user = userEvent.setup();
    const answered = [
      turn({}),
      turn({
        id: 't1',
        order: 1,
        speaker: 'CANDIDATE',
        kind: 'ANSWER',
        text: 'I build React apps.',
        language: { ok: true, corrections: [] },
        assessment: { verdict: 'CORRECT', note: 'Clear, but say what you built.' },
      }),
      turn({ id: 't2', order: 2, kind: 'FOLLOW_UP', text: 'Which app?' }),
    ];
    const off = setup(view({ turns: answered, answered: 1 }));
    await user.click(await screen.findByRole('button', { name: 'Go on with the interview' }));
    await waitFor(() => expect(off.voice.said).toEqual(['Which app?']));
    expect(screen.queryByLabelText('Feedback on your last answer')).toBeNull();
    off.unmount();

    const on = setup(
      view({
        turns: answered,
        answered: 1,
        options: {
          feedbackAfterEach: true,
          nudges: false,
          naturalVoice: false,
          camera: false,
          recording: false,
        },
      }),
    );
    await user.click(await screen.findByRole('button', { name: 'Go on with the interview' }));
    expect(await screen.findByLabelText('Feedback on your last answer')).toHaveTextContent(
      'Clear, but say what you built.',
    );
    on.unmount();
  });

  it('says when the page cannot use the microphone', async () => {
    const request: RequestMock = vi.fn(async (path: string) =>
      path === '/mock-interviews/m1'
        ? view()
        : { id: 'p1', status: 'READY', technologies: [], mockInterviews: [] },
    );
    renderLearn(
      <VoiceInterviewDepsProvider deps={{ canUseMedia: () => false }}>
        <MockInterviewPage interviewId="m1" />
      </VoiceInterviewDepsProvider>,
      { request },
    );
    expect(await screen.findByText("This page can't use the microphone")).toBeInTheDocument();
  });

  it('reports how the candidate came across', async () => {
    const delivery: DeliverySummary = {
      answers: 3,
      speechSec: 180,
      words: 420,
      wpm: 140,
      fillerCount: 9,
      fillersPerMinute: 3,
      topFillers: [{ word: 'um', count: 6 }],
      avgPauseBeforeMs: 1_800,
      longestPauseBeforeMs: 4_000,
      avgAnswerSec: 60,
      camera: {
        samples: 700,
        faceVisiblePct: 97,
        eyeContactPct: 48,
        uprightPct: 81,
        smilePct: 22,
        fidgetMoments: 2,
        faceTouches: 1,
        longestFlatMs: 40_000,
        framing: 'GOOD',
        light: 'BACKLIT',
      },
      tips: [
        'Look into the camera lens.',
        'Put the light in front of you.',
        'Swap um for a pause.',
      ],
    };
    const answerDelivery: AnswerDelivery = {
      atMs: 2_000,
      durationMs: 62_000,
      speechMs: 60_000,
      pauseBeforeMs: 1_500,
      longestPauseMs: 900,
      words: 140,
      wpm: 140,
      fillers: { um: 2 },
      fillerCount: 2,
      camera: {
        samples: 240,
        faceVisiblePct: 100,
        eyeContactPct: 50,
        uprightPct: 80,
        smilePct: 20,
        fidgetMoments: 1,
        faceTouches: 0,
        longestFlatMs: 10_000,
        framing: 'GOOD',
        light: 'GOOD',
        timeline: [
          { t: 0, posture: 'UPRIGHT', eye: true, fidget: false },
          { t: 1, posture: 'SLOUCHING', eye: false, fidget: true },
        ],
      },
    };
    setup(
      view({
        status: 'COMPLETED',
        delivery,
        overallScore: 7,
        turns: [
          turn({}),
          turn({
            id: 't1',
            order: 1,
            speaker: 'CANDIDATE',
            kind: 'ANSWER',
            text: 'I build React apps.',
            delivery: answerDelivery,
          }),
        ],
        report: {
          overallScore: 7,
          verdict: 'HIRE',
          summary: 'Solid.',
          dimensions: [],
          questions: [
            {
              turnOrder: 0,
              question: 'About you',
              answerSummary: 'React apps.',
              score: 7,
              wentWell: 'Clear.',
              couldBeBetter: 'A result.',
              strongerAnswer: 'With numbers.',
            },
          ],
          language: { score: 7, patterns: [], note: 'Fine.' },
          strengths: [],
          improvements: [],
          nextSteps: [],
          communication: {
            clarity: 'Easy to follow.',
            structure: 'The project story had no result.',
            confidence: 'Some hedging.',
            enthusiasm: 'Warm.',
            note: 'End each story with the result.',
          },
        },
      }),
    );
    const section = await screen.findByRole('region', { name: 'How you came across' });
    expect(within(section).getByRole('group', { name: 'Eye contact' })).toHaveTextContent('48%');
    expect(within(section).getByRole('group', { name: 'Pace' })).toHaveTextContent('140 wpm');
    expect(within(section).getByRole('group', { name: 'Filler words' })).toHaveTextContent(
      '"um" ×6',
    );
    expect(within(section).getByRole('list', { name: 'Tips' }).children).toHaveLength(3);
    expect(
      within(section).getByText('Structure: The project story had no result.'),
    ).toBeInTheDocument();
    expect(
      within(section).getByRole('img', { name: /Posture and eye contact/ }),
    ).toBeInTheDocument();
    expect(within(section).getByText(/Your video never leaves this computer/)).toBeInTheDocument();
    expect(screen.getAllByRole('list', { name: 'How it came across' })[0]).toHaveTextContent(
      'Eye contact 50%',
    );
  });
});
