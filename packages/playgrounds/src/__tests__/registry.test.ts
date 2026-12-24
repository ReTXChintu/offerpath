import { describe, expect, it, vi } from 'vitest';

import { compareVersions, planUpdate } from '../registry';
import { createNodeRunner } from '../runners/node';
import { loadPlugin } from '../loader';

describe('plugin versions', () => {
  it('orders semver versions', () => {
    expect(compareVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareVersions('1.0.0', '1.0.0')).toBe(0);
    expect(compareVersions('1.0.0-rc.1', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('2.0.0', '10.0.0')).toBeLessThan(0);
  });
});

describe('an update keeps progress (plan 3.7)', () => {
  const steps = [
    { key: 'a/one', contentHash: 'h1' },
    { key: 'a/two', contentHash: 'h2-new' },
    { key: 'a/renamed', contentHash: 'h3', formerIds: ['old'] },
  ];
  it('moves renamed steps, reviews changed passed ones, keeps removed history', () => {
    const plan = planUpdate(
      [
        { stepId: 'a/one', status: 'PASSED', contentHash: 'h1' },
        { stepId: 'a/two', status: 'PASSED', contentHash: 'h2' },
        { stepId: 'a/old', status: 'PASSED', contentHash: 'h3' },
        { stepId: 'a/gone', status: 'STARTED', contentHash: 'x' },
      ],
      steps,
    );
    expect(plan.renames).toEqual([{ from: 'a/old', to: 'a/renamed' }]);
    expect(plan.review).toEqual(['a/two']);
    expect(plan.removed).toEqual(['a/gone']);
  });
  it('does not review a started step or one that did not change', () => {
    const plan = planUpdate(
      [
        { stepId: 'a/one', status: 'PASSED', contentHash: 'h1' },
        { stepId: 'a/two', status: 'STARTED', contentHash: 'h2' },
      ],
      steps,
    );
    expect(plan.review).toEqual([]);
  });
  it('never renames onto a step that already has progress', () => {
    const plan = planUpdate(
      [
        { stepId: 'a/old', status: 'PASSED', contentHash: 'h3' },
        { stepId: 'a/renamed', status: 'PASSED', contentHash: 'h3' },
      ],
      steps,
    );
    expect(plan.renames).toEqual([]);
    expect(plan.removed).toEqual(['a/old']);
  });
});

describe('the node runner', () => {
  const plugin = loadPlugin({
    'plugin.json': JSON.stringify({
      id: 'rest',
      version: '1.0.0',
      format: 1,
      title: 'REST',
      summary: 'x',
      topics: ['rest'],
      runtime: { kind: 'node', harness: 'harness/index.mjs' },
      offline: false,
    }),
    'harness/index.mjs': 'export async function check() {}',
    'lessons/01-a/lesson.md':
      '---\nid: a\ntitle: A\n---\n\n## step one\ntitle: One\nkind: code\nlang: javascript\ncheck: lib\n\n### task\nDo it.\n\n### hints\n1. A hint.\n',
    'lessons/01-a/steps/01-one/starter.js': 'x',
    'lessons/01-a/steps/01-one/solution.js': 'y',
  });
  const step = plugin.lessons[0]!.steps[0]!;

  it('sends the step and code to the desktop host', async () => {
    const run = vi.fn(async () => ({
      passed: true,
      checks: [{ id: 'c', label: 'ok', ok: true }],
      output: [],
      ms: 12,
    }));
    const host = { run, status: vi.fn(), install: vi.fn(), remove: vi.fn(), stopHelper: vi.fn() };
    const statuses: string[] = [];
    const runner = createNodeRunner(plugin, host, { onStatus: (s) => statuses.push(s.state) });
    const result = await runner.check(step, 'code');
    expect(result?.passed).toBe(true);
    expect(run).toHaveBeenCalledWith(
      'rest',
      expect.objectContaining({ id: 'one', key: 'a/one' }),
      'code',
    );
    expect(statuses).toEqual(['starting', 'ready']);
  });

  it('turns a host error into a stopped run', async () => {
    const host = {
      run: vi.fn(async () => {
        throw { message: 'The REST plugin is not installed on this computer.' };
      }),
      status: vi.fn(),
      install: vi.fn(),
      remove: vi.fn(),
      stopHelper: vi.fn(),
    };
    const result = await createNodeRunner(plugin, host).check(step, 'code');
    expect(result?.stopped).toBe(true);
    expect(result?.checks[0]!.message).toMatch(/not installed/);
  });
});
