import { type ZodError } from 'zod';

import {
  checkSpecSchema,
  lessonSchema,
  manifestSchema,
  stepKindSchema,
  stepTestsSchema,
  type CheckSpec,
  type Lesson,
  type Plugin,
  type Step,
} from './format';
import { parseHints, parseLessonMd, type FrontValue, LessonFormatError } from './lesson-md';

/** A plugin as plain files: path (relative to the plugin's folder, `/`-separated) → text. */
export type PluginFiles = Record<string, string>;

export class PluginLoadError extends Error {
  constructor(
    readonly problems: string[],
    pluginId = 'plugin',
  ) {
    super(`${pluginId} does not load:\n- ${problems.join('\n- ')}`);
    this.name = 'PluginLoadError';
  }
}

/** FNV-1a, twice with different seeds: a short, stable content hash in any runtime. */
export function contentHash(...parts: (string | undefined)[]): string {
  const text = parts.map((p) => p ?? '').join('\u0000');
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

/** `05-windows` → `windows`; the number only orders folders. */
export function stripOrder(name: string): { order: number; id: string } {
  const m = /^(\d+)-(.+)$/.exec(name);
  return m ? { order: Number(m[1]), id: m[2]! } : { order: 0, id: name };
}

const asString = (v: FrontValue | undefined): string | undefined =>
  v === undefined ? undefined : Array.isArray(v) ? v.join(', ') : String(v);
const asNumber = (v: FrontValue | undefined): number | undefined =>
  typeof v === 'number' ? v : undefined;
const asList = (v: FrontValue | undefined): string[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [String(v)];

/** `result ordered` → `{ type: 'result', ordered: true }`. */
export function parseCheckSpec(value: string | undefined): CheckSpec | undefined {
  if (!value) return undefined;
  const [type, ...flags] = value.trim().split(/\s+/);
  if (type === 'result') return { type: 'result', ordered: flags.includes('ordered') };
  return checkSpecSchema.parse({ type });
}

const STEP_FILE = /^(starter|solution)\.[a-z0-9]+$/;
/** The file with a step's checks, by its check type: not an extra file. */
const checksFile = (check: CheckSpec | undefined) =>
  check?.type === 'tests' ? 'tests.json' : 'checks.js';

/** Problems with a `tests.json`, or none. */
function testsProblems(text: string | undefined, where: string): string[] {
  if (text === undefined) return [`${where}: "check: tests" needs a tests.json`];
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return [`${where}: tests.json is not valid JSON: ${(e as Error).message}`];
  }
  const r = stepTestsSchema.safeParse(json);
  if (!r.success) return zodProblems(r.error, `${where} tests.json`);
  if (r.data.every((t) => t.stretch))
    return [`${where}: tests.json needs a test that is not a stretch goal`];
  return [];
}

function zodProblems(error: ZodError, where: string): string[] {
  return error.issues.map((i) => `${where}: ${i.path.join('.') || '(root)'}: ${i.message}`);
}

/**
 * Builds a plugin from its files and checks it against the format. Every
 * problem is reported at once, so a converter run lists them all.
 */
export function loadPlugin(files: PluginFiles): Plugin {
  const problems: string[] = [];
  const manifestText = files['plugin.json'];
  if (!manifestText) throw new PluginLoadError(['plugin.json is missing']);
  let manifestJson: unknown;
  try {
    manifestJson = JSON.parse(manifestText);
  } catch (e) {
    throw new PluginLoadError([`plugin.json is not valid JSON: ${(e as Error).message}`]);
  }
  const manifestResult = manifestSchema.safeParse(manifestJson);
  if (!manifestResult.success) {
    throw new PluginLoadError(zodProblems(manifestResult.error, 'plugin.json'));
  }
  const manifest = manifestResult.data;
  const root = manifest.lessons.replace(/\/?$/, '/');

  // lessons/<NN-id>/lesson.md
  const lessonDirs = new Map<string, { order: number; id: string }>();
  for (const path of Object.keys(files)) {
    if (!path.startsWith(root)) continue;
    const [dir, file] = path.slice(root.length).split('/');
    if (dir && file === 'lesson.md') lessonDirs.set(dir, stripOrder(dir));
  }
  if (!lessonDirs.size) problems.push(`no lessons under ${root}`);

  const lessons: Lesson[] = [];
  const lessonIds = new Set<string>();
  for (const [dir, { order, id: dirId }] of [...lessonDirs].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const file = `${root}${dir}/lesson.md`;
    try {
      const parsed = parseLessonMd(files[file]!, file);
      const lessonId = asString(parsed.meta.id) ?? dirId;
      if (lessonIds.has(lessonId)) problems.push(`${file}: two lessons have the id "${lessonId}"`);
      lessonIds.add(lessonId);

      // steps/<NN-id>/<files>
      const stepFiles = new Map<string, Record<string, string>>();
      // steps/<NN-id>/variants/<NN-id>/<files>: review variants.
      const variantFiles = new Map<string, Map<string, Record<string, string>>>();
      const stepPrefix = `${root}${dir}/steps/`;
      for (const [path, text] of Object.entries(files)) {
        if (!path.startsWith(stepPrefix)) continue;
        const [stepDir, name, variantDir, variantFile] = path.slice(stepPrefix.length).split('/');
        if (!stepDir || !name) continue;
        const stepId = stripOrder(stepDir).id;
        if (name === 'variants' && variantDir && variantFile) {
          const byStep = variantFiles.get(stepId) ?? new Map<string, Record<string, string>>();
          const bag = byStep.get(variantDir) ?? {};
          bag[variantFile] = text;
          byStep.set(variantDir, bag);
          variantFiles.set(stepId, byStep);
          continue;
        }
        const bag = stepFiles.get(stepId) ?? {};
        bag[name] = text;
        stepFiles.set(stepId, bag);
      }

      const steps: Step[] = [];
      for (const block of parsed.steps) {
        const where = `${file} step ${block.id}`;
        const bag = stepFiles.get(block.id) ?? {};
        stepFiles.delete(block.id);
        const starter = Object.entries(bag).find(([n]) => n.startsWith('starter.'))?.[1];
        const solution = Object.entries(bag).find(([n]) => n.startsWith('solution.'))?.[1];
        const kind = stepKindSchema.safeParse(asString(block.meta.kind) ?? 'read');
        let check: CheckSpec | undefined;
        try {
          check = parseCheckSpec(asString(block.meta.check));
        } catch {
          problems.push(`${where}: unknown check "${asString(block.meta.check)}"`);
        }
        const checksName = checksFile(check);
        const checks = bag[checksName];
        const extra: Record<string, string> = {};
        for (const [name, text] of Object.entries(bag)) {
          if (!STEP_FILE.test(name) && name !== checksName) extra[name] = text;
        }
        const s = block.sections;
        const variants = [
          ...(variantFiles.get(block.id) ?? new Map<string, Record<string, string>>()),
        ]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([vdir, vbag]) => {
            const vextra: Record<string, string> = {};
            for (const [name, text] of Object.entries(vbag)) {
              if (!STEP_FILE.test(name) && name !== checksName && name !== 'variant.md')
                vextra[name] = text;
            }
            return {
              id: stripOrder(vdir).id,
              task: vbag['variant.md']?.trim() || undefined,
              starter: Object.entries(vbag).find(([n]) => n.startsWith('starter.'))?.[1],
              solution: Object.entries(vbag).find(([n]) => n.startsWith('solution.'))?.[1],
              checks: vbag[checksName],
              extra: vextra,
            };
          });
        variantFiles.delete(block.id);
        const candidate = {
          id: block.id,
          key: `${lessonId}/${block.id}`,
          title: asString(block.meta.title) ?? block.id,
          kind: kind.success ? kind.data : block.meta.kind,
          lang: asString(block.meta.lang),
          minutes: asNumber(block.meta.minutes),
          concept: s.concept || undefined,
          interview: s.interview || undefined,
          task: s.task || undefined,
          hints: parseHints(s.hints),
          why: s.why || undefined,
          prompt: s.prompt || asString(block.meta.prompt),
          keyPoints: asList(block.meta.keyPoints),
          choices: parseHints(s.choices),
          answer: asNumber(block.meta.answer),
          check,
          starter,
          solution,
          checks,
          extra,
          medals: block.meta.medals === true,
          formerIds: asList(block.meta.formerIds),
          variants,
          contentHash: contentHash(s.task, starter, solution, checks, asString(block.meta.check)),
        };
        const result = lessonSchema.shape.steps.element.safeParse(candidate);
        if (!result.success) {
          problems.push(...zodProblems(result.error, where));
          continue;
        }
        const step = result.data;
        if (step.kind === 'code') {
          if (!step.check) problems.push(`${where}: a code step needs "check:"`);
          if (step.starter === undefined) problems.push(`${where}: starter file is missing`);
          if (step.solution === undefined) problems.push(`${where}: solution file is missing`);
          if (step.check?.type === 'script' && !step.checks) {
            problems.push(`${where}: "check: script" needs a checks.js`);
          }
          if (step.check?.type === 'tests') {
            problems.push(...testsProblems(step.checks, where));
            for (const v of step.variants)
              if (v.checks !== undefined)
                problems.push(...testsProblems(v.checks, `${where} variant ${v.id}`));
          }
          if (!step.hints.length) problems.push(`${where}: needs at least one hint`);
        }
        if (step.variants.length && step.kind !== 'code') {
          problems.push(`${where}: only code steps have review variants`);
        }
        if (new Set(step.variants.map((v) => v.id)).size !== step.variants.length) {
          problems.push(`${where}: two review variants have the same id`);
        }
        if (step.medals && step.kind !== 'code') {
          problems.push(`${where}: only code steps have medals`);
        }
        if (step.kind === 'predict' && (step.answer === undefined || !step.choices.length)) {
          problems.push(`${where}: a predict step needs choices and "answer:"`);
        }
        steps.push(step);
      }
      for (const orphan of variantFiles.keys()) {
        problems.push(`${stepPrefix}${orphan}/variants: no "## step ${orphan}" for these variants`);
      }
      for (const orphan of stepFiles.keys()) {
        problems.push(`${stepPrefix}${orphan}: a step folder with no "## step ${orphan}"`);
      }

      const lesson = lessonSchema.safeParse({
        id: lessonId,
        title: asString(parsed.meta.title) ?? lessonId,
        order: asNumber(parsed.meta.order) ?? order,
        group: asString(parsed.meta.group),
        minutes: asNumber(parsed.meta.minutes),
        interviewWeight: asNumber(parsed.meta.interviewWeight),
        topics: asList(parsed.meta.topics),
        concept: parsed.sections.concept || undefined,
        interview: parsed.sections.interview || undefined,
        project: parsed.meta.project === true,
        steps,
      });
      if (lesson.success) lessons.push(lesson.data);
      else problems.push(...zodProblems(lesson.error, file));
    } catch (e) {
      if (e instanceof LessonFormatError) problems.push(e.message);
      else throw e;
    }
  }

  if (manifest.runtime.styles && manifest.runtime.kind !== 'dom')
    problems.push('plugin.json: runtime.styles is for dom plugins');
  if (manifest.runtime.kind === 'node' && !manifest.runtime.harness)
    problems.push('plugin.json: a node plugin needs runtime.harness');
  for (const key of ['seed', 'lib', 'checkLib', 'typecheck', 'harness', 'services'] as const) {
    const path = manifest.runtime[key];
    if (path && files[path] === undefined)
      problems.push(`plugin.json: runtime.${key} "${path}" is missing`);
  }
  if (problems.length) throw new PluginLoadError(problems, manifest.id);

  lessons.sort((a, b) => a.order - b.order);
  const other: Record<string, string> = {};
  for (const [path, text] of Object.entries(files)) {
    if (!path.startsWith(root)) other[path] = text;
  }
  return { manifest, lessons, files: other };
}

/** Every step of a plugin in lesson order, with its lesson. */
export function stepsOf(plugin: Pick<Plugin, 'lessons'>): { lesson: Lesson; step: Step }[] {
  return plugin.lessons.flatMap((lesson) => lesson.steps.map((step) => ({ lesson, step })));
}

/** Steps that count toward progress: everything you finish by doing (read steps too). */
export function countableSteps(plugin: Pick<Plugin, 'lessons'>): Step[] {
  return stepsOf(plugin).map((s) => s.step);
}

export function findStep(
  plugin: Pick<Plugin, 'lessons'>,
  key: string,
): { lesson: Lesson; step: Step } | undefined {
  return stepsOf(plugin).find(
    ({ lesson, step }) =>
      step.key === key || step.formerIds.some((f) => `${lesson.id}/${f}` === key || f === key),
  );
}
