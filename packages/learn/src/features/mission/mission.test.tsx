import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderLearn } from '../../__tests__/harness';
import { MissionCard } from './MissionCard';
import { MissionPage } from './MissionPage';
import { MISSIONS } from './missions';
import { loadProgress } from './progress';
import { createWorkerRunner } from './runner';
import type { RunResult } from './types';

vi.mock('@monaco-editor/react', () => ({
  default: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <textarea aria-label="code" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const mission = MISSIONS[0]!;

/** Bronze when the code says "works", silver when it says "fast". */
const fakeRun = async (_: unknown, code: string): Promise<RunResult> => {
  const works = code.includes('works');
  return {
    tests: mission.tests.map((t) => ({
      name: t.name,
      passed: works,
      ms: 1,
      ...(works ? {} : { error: 'expected ["e1"], got undefined' }),
    })),
    silver: works ? { name: 's', passed: code.includes('fast'), ms: 420 } : null,
    logs: code.includes('log') ? ['hello'] : [],
  };
};

const type = (code: string) =>
  fireEvent.change(screen.getByLabelText('code'), { target: { value: code } });

beforeEach(() => localStorage.clear());

describe('MissionPage', () => {
  it('checks by itself while typing, and celebrates bronze, then silver', async () => {
    renderLearn(<MissionPage missionId={mission.id} run={fakeRun} />);
    expect((await screen.findAllByText(/got undefined/))[0]).toBeInTheDocument();
    expect(screen.queryByText(mission.concept.name)).not.toBeInTheDocument();

    type('works log');
    expect(await screen.findByText('Bronze!')).toBeInTheDocument();
    expect(screen.getByText('hello')).toBeInTheDocument();

    type('works fast');
    expect(await screen.findByText('Silver!')).toBeInTheDocument();
    // Only now is the idea named.
    expect(screen.getByRole('heading', { name: mission.concept.name })).toBeInTheDocument();
    expect(loadProgress().records[mission.id]).toMatchObject({
      medal: 'SILVER',
      draft: 'works fast',
    });
  });

  it('gives hints one at a time, and the lesson when asked', async () => {
    const user = userEvent.setup();
    renderLearn(<MissionPage missionId={mission.id} run={fakeRun} />);
    await user.click(screen.getByRole('button', { name: 'Give me a nudge' }));
    expect(screen.getByText(/have I seen this before/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Teach me the idea' }));
    expect(screen.getByRole('heading', { name: mission.concept.name })).toBeInTheDocument();
  });

  it('keeps unfinished code for next time', async () => {
    const first = renderLearn(<MissionPage missionId={mission.id} run={fakeRun} />);
    type('half done');
    await waitFor(() => expect(loadProgress().records[mission.id]?.draft).toBe('half done'));
    first.unmount();
    renderLearn(<MissionPage missionId={mission.id} run={fakeRun} />);
    expect(screen.getByLabelText('code')).toHaveValue('half done');
  });

  it('says so when the code could not be checked', async () => {
    renderLearn(
      <MissionPage missionId={mission.id} run={() => Promise.reject(new Error('no engine'))} />,
    );
    expect(await screen.findByText('no engine')).toBeInTheDocument();
  });
});

describe('MissionCard', () => {
  it('shows one mission, and another one when asked', async () => {
    const user = userEvent.setup();
    const { navigator } = renderLearn(<MissionCard />);
    const title = screen.getByRole('heading').textContent;
    await user.click(screen.getByRole('button', { name: 'Give me another one' }));
    expect(screen.getByRole('heading').textContent).not.toBe(title);
    await user.click(screen.getByRole('button', { name: /Solve it|Find the bug/ }));
    expect(navigator.navigate).toHaveBeenCalledWith(
      expect.stringMatching(/^\/mission\//),
      undefined,
    );
  });
});

describe('the worker runner', () => {
  it('drops an older run for a newer one', async () => {
    const workers: {
      postMessage: ReturnType<typeof vi.fn>;
      terminate: ReturnType<typeof vi.fn>;
      onmessage?: (e: MessageEvent) => void;
    }[] = [];
    const runner = createWorkerRunner(() => {
      const w = { postMessage: vi.fn(), terminate: vi.fn() };
      workers.push(w);
      return w as unknown as Worker;
    });
    const old = runner.run(mission, 'old');
    const fresh = runner.run(mission, 'new');
    expect(await old).toBeNull();
    expect(workers[0]!.terminate).toHaveBeenCalled();
    const result: RunResult = { tests: [], silver: null, logs: [] };
    const { id } = workers[1]!.postMessage.mock.calls[0]![0] as { id: number };
    workers[1]!.onmessage!({ data: { id, result } } as MessageEvent);
    expect(await fresh).toBe(result);
  });
});
