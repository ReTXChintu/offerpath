import { describe, expect, it } from 'vitest';

import { contentHash, findStep, loadPlugin, PluginLoadError, stepsOf } from '../loader';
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
