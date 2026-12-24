import { describe, expect, it } from 'vitest';

import { contentHash, findStep, loadPlugin, PluginLoadError, stepsOf } from '../loader';
import { reviewVariant, withVariant } from '../format';
import { formatHints, parseHints, parseLessonMd } from '../lesson-md';

import { tinyPlugin } from './fixtures';

describe('lesson.md', () => {
  it('keeps unknown ### headings as text and reads step meta', () => {
    const parsed = parseLessonMd(tinyPlugin()['lessons/01-basics/lesson.md']!);
    expect(parsed.meta).toMatchObject({ id: 'basics', minutes: 10, topics: ['sql', 'postgresql'] });
    expect(parsed.sections.concept).toBe('The lesson intro.');
    expect(parsed.steps.map((s) => s.id)).toEqual(['intro', 'select', 'insert']);
    expect(parsed.steps[0]!.sections.concept).toContain('### Frames');
    expect(parsed.steps[1]!.meta).toMatchObject({ kind: 'code', check: 'result ordered' });
  });

  it('round-trips hints, code blocks included', () => {
    const hints = ['Use SELECT.', 'ORDER BY id:\n```sql\nSELECT name FROM t ORDER BY id;\n```'];
    expect(parseHints(formatHints(hints))).toEqual(hints);
  });

  it('refuses a lesson without front matter', () => {
    expect(() => parseLessonMd('## step a\nkind: read')).toThrow(/front matter/);
  });
});

describe('loadPlugin', () => {
  it('loads steps with their files, checks and keys', () => {
    const plugin = loadPlugin(tinyPlugin());
    expect(plugin.manifest).toMatchObject({ id: 'tiny', phone: 'read-and-predict', dependsOn: [] });
    expect(plugin.lessons).toHaveLength(1);
    const [lesson] = plugin.lessons;
    expect(lesson).toMatchObject({ id: 'basics', title: 'Basics', order: 1, interviewWeight: 2 });
    const select = lesson!.steps[1]!;
    expect(select).toMatchObject({
      key: 'basics/select',
      kind: 'code',
      lang: 'sql',
      check: { type: 'result', ordered: true },
      starter: 'SELECT name FROM t;\n',
    });
    expect(select.hints).toHaveLength(2);
    expect(lesson!.steps[2]!.checks).toContain('export default');
    expect(plugin.files['seed.sql']).toContain('CREATE TABLE');
    expect(stepsOf(plugin)).toHaveLength(3);
  });

  it('finds a step by an old id', () => {
    const plugin = loadPlugin(tinyPlugin());
    expect(findStep(plugin, 'basics/old-select')?.step.key).toBe('basics/select');
  });

  it('reports every problem at once', () => {
    const files = tinyPlugin({
      'lessons/01-basics/steps/02-select/solution.sql': undefined,
      'lessons/01-basics/steps/03-insert/checks.js': undefined,
      'lessons/01-basics/steps/09-orphan/starter.sql': 'x',
    });
    try {
      loadPlugin(files);
      throw new Error('should not load');
    } catch (e) {
      expect(e).toBeInstanceOf(PluginLoadError);
      const problems = (e as PluginLoadError).problems.join('\n');
      expect(problems).toContain('step select: solution file is missing');
      expect(problems).toContain('"check: script" needs a checks.js');
      expect(problems).toContain('steps/orphan: a step folder with no');
    }
  });

  it('refuses a bad manifest', () => {
    const files = tinyPlugin({ 'plugin.json': JSON.stringify({ id: 'Bad Id', format: 2 }) });
    expect(() => loadPlugin(files)).toThrow(PluginLoadError);
  });

  it('changes a step hash only when its task, code or checks change', () => {
    const a = loadPlugin(tinyPlugin());
    const b = loadPlugin(
      tinyPlugin({
        'lessons/01-basics/steps/02-select/solution.sql': 'SELECT name FROM t ORDER BY 1;',
      }),
    );
    expect(a.lessons[0]!.steps[1]!.contentHash).not.toBe(b.lessons[0]!.steps[1]!.contentHash);
    expect(a.lessons[0]!.steps[2]!.contentHash).toBe(b.lessons[0]!.steps[2]!.contentHash);
    expect(contentHash('x')).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('review variants', () => {
  const V = 'lessons/01-basics/steps/02-select/variants/';
  const withVariants = (extra: Record<string, string>) => loadPlugin(tinyPlugin(extra));

  it("loads a step's variants in folder order, with their own task, code and extra files", () => {
    const plugin = withVariants({
      [`${V}02-by-price/variant.md`]: 'Names by price.\n',
      [`${V}02-by-price/starter.sql`]: 'SELECT 1;',
      [`${V}02-by-price/solution.sql`]: 'SELECT name FROM t ORDER BY price;',
      [`${V}01-by-id/starter.sql`]: 'SELECT 2;',
      [`${V}01-by-id/solution.sql`]: 'SELECT name FROM t ORDER BY id;',
      [`${V}01-by-id/variables.json`]: '{}',
    });
    const step = findStep(plugin, 'basics/select')!.step;
    expect(step.variants.map((v) => v.id)).toEqual(['by-id', 'by-price']);
    expect(step.variants[0]).toMatchObject({ task: undefined, extra: { 'variables.json': '{}' } });
    expect(step.variants[1]!.task).toBe('Names by price.');

    const asked = withVariant(step, step.variants[1]);
    expect(asked).toMatchObject({
      key: 'basics/select',
      task: 'Names by price.',
      starter: 'SELECT 1;',
      solution: 'SELECT name FROM t ORDER BY price;',
      contentHash: step.contentHash,
    });
    expect(withVariant(step, step.variants[0]).task).toBe(step.task);
    expect(withVariant(step, null)).toBe(step);
  });

  it('takes turns: each variant, then the step itself', () => {
    const plugin = withVariants({
      [`${V}01-a/starter.sql`]: 'SELECT 1;',
      [`${V}01-a/solution.sql`]: 'SELECT 2;',
    });
    const step = findStep(plugin, 'basics/select')!.step;
    expect(reviewVariant(step, 0)?.id).toBe('a');
    expect(reviewVariant(step, 1)).toBeNull();
    expect(reviewVariant(step, 2)?.id).toBe('a');
    expect(reviewVariant({ ...step, variants: [] }, 0)).toBeNull();
  });

  it('refuses a variant without a solution, or for a step that is not there', () => {
    expect(() =>
      withVariants({
        [`${V}01-a/starter.sql`]: 'SELECT 1;',
        'lessons/01-basics/steps/09-nope/variants/01-b/starter.sql': 'SELECT 1;',
      }),
    ).toThrow(
      expect.objectContaining({
        problems: expect.arrayContaining([
          expect.stringMatching(/variants\.0\.solution/),
          expect.stringMatching(/nope\/variants: no "## step nope"/),
        ]),
      }),
    );
  });
});
