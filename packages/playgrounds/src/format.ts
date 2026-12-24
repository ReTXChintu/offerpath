import { z } from 'zod';

/**
 * The playground plugin format, version 1 (docs/learn.md).
 *
 * A plugin is a folder of plain files: `plugin.json` (the manifest below),
 * `lessons/<NN-id>/lesson.md` and, per code step,
 * `lessons/<NN-id>/steps/<NN-id>/{starter,solution}.<ext>` plus `checks.js`
 * for script checks. Runners ship inside Offerpath; a plugin is data.
 */
export const PLUGIN_FORMAT = 1;

const id = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Use lowercase letters, digits and dashes.')
  .max(60);

export const runtimeKindSchema = z.enum(['none', 'wasm-sql', 'wasm-js', 'node', 'remote-emulator']);
export type RuntimeKind = z.infer<typeof runtimeKindSchema>;

export const manifestSchema = z.object({
  id,
  version: z.string().regex(/^\d+\.\d+\.\d+(-[\w.]+)?$/, 'Use a semver version, e.g. 1.0.0.'),
  format: z.literal(PLUGIN_FORMAT),
  title: z.string().min(1).max(80),
  /** One line for the library card. */
  summary: z.string().min(1).max(300),
  /** Matched against job description skills and prep lessons. */
  topics: z.array(z.string().min(1).max(40)).min(1),
  runtime: z.object({
    kind: runtimeKindSchema,
    /** Informational, e.g. "pglite@0.6". */
    engine: z.string().optional(),
    /**
     * wasm-sql: a SQL file that builds the sample database once.
     * wasm-js: the plugin's own library, evaluated in QuickJS before checks.
     */
    seed: z.string().optional(),
    lib: z.string().optional(),
    /** A file prepended to every script check (shared helpers). */
    checkLib: z.string().optional(),
    /**
     * wasm-js: a declaration file with the ES library (plugins/build.mjs writes
     * it). When set, the learner's code is TypeScript: it is type-checked and
     * compiled in the worker, and the JavaScript runs in QuickJS.
     */
    typecheck: z.string().optional(),
    /** How long one check run may take before its worker is stopped. */
    timeoutMs: z.number().int().min(1000).max(120_000).optional(),
    /**
     * node: the plugin's check harness, a module the desktop's Node helper
     * runs in a child process per check (`export async function check(job)`).
     */
    harness: z.string().optional(),
    /** node: a module started once per helper and shared by runs (e.g. an in-memory MongoDB). */
    services: z.string().optional(),
    /** node: the Node major version the dependency pack is built for. */
    node: z.number().int().min(18).max(40).optional(),
    /** node: the memory cap of one run, in MB (V8's old space; the helper adds a hard cap). */
    memoryMb: z.number().int().min(64).max(4096).optional(),
    /** node: the dependency pack's version; bumped when `deps/package.json` changes. */
    deps: z.string().optional(),
  }),
  offline: z.boolean(),
  phone: z.enum(['full', 'read-and-predict', 'none']).default('read-and-predict'),
  /** The mini project the plugin ends with, for the library card. */
  project: z.string().max(80).optional(),
  dependsOn: z.array(id).default([]),
  recommends: z.array(id).default([]),
  lessons: z.string().default('lessons/'),
  questions: z.string().optional(),
  license: z.string().default('personal'),
  /** Where it came from, for converted plugins. */
  source: z.string().optional(),
});
export type PluginManifest = z.infer<typeof manifestSchema>;

export const stepKindSchema = z.enum([
  'read',
  'predict',
  'code',
  'files',
  'test-writing',
  'explain',
  'project',
]);
export type StepKind = z.infer<typeof stepKindSchema>;

/**
 * How a code step is checked.
 * - `result` / `result ordered`: compare the result rows with the solution's (wasm-sql).
 * - `script`: the step's `checks.js` runs in the sandbox with the learner's code.
 * - `lib`: the plugin library's own `check(stepId, code)` runs (wasm-js).
 */
export const checkSpecSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('result'), ordered: z.boolean().default(false) }),
  z.object({ type: z.literal('script') }),
  z.object({ type: z.literal('lib') }),
]);
export type CheckSpec = z.infer<typeof checkSpecSchema>;

/**
 * A small variant of a code step for spaced review (`steps/<NN-id>/variants/<NN-id>/`):
 * the same idea on other data or another field, with its own task, starter and
 * solution (and checks.js or extra files when it needs them). Review shows one
 * instead of the same task again; `pnpm plugins:verify` proves each one.
 */
export const stepVariantSchema = z.object({
  id,
  /** `variant.md`: the variant's task; the step's own task when absent. */
  task: z.string().optional(),
  starter: z.string(),
  solution: z.string(),
  /** Its own checks.js; the step's when absent. */
  checks: z.string().optional(),
  /** Extra files (e.g. variables.json), over the step's own. */
  extra: z.record(z.string()).default({}),
});
export type StepVariant = z.infer<typeof stepVariantSchema>;

export const stepSchema = z.object({
  /** Stable within its lesson; progress is keyed by `lessonId/stepId`. */
  id,
  /** `lessonId/stepId`. */
  key: z.string(),
  title: z.string().min(1),
  kind: stepKindSchema,
  /** Editor language: sql, graphql, javascript. */
  lang: z.string().optional(),
  minutes: z.number().positive().optional(),
  concept: z.string().optional(),
  /** "Say this in the interview". */
  interview: z.string().optional(),
  task: z.string().optional(),
  /** Weakest first. */
  hints: z.array(z.string().min(1)),
  /** A short "why this works", shown once the checks pass. */
  why: z.string().optional(),
  /** For explain steps. */
  prompt: z.string().optional(),
  keyPoints: z.array(z.string()).default([]),
  /** For predict steps: the choices, and the right one's index. */
  choices: z.array(z.string()).default([]),
  answer: z.number().int().min(0).optional(),
  check: checkSpecSchema.optional(),
  starter: z.string().optional(),
  solution: z.string().optional(),
  /** Script check source (`checks.js`), when `check.type` is `script`. */
  checks: z.string().optional(),
  /** Extra values the plugin's library reads, e.g. GraphQL variables as JSON. */
  extra: z.record(z.string()).default({}),
  /** Earlier ids of this step, so renaming keeps progress. */
  formerIds: z.array(z.string()).default([]),
  /** Review variants (code steps only); none means review repeats the step. */
  variants: z.array(stepVariantSchema).default([]),
  /** A hash of the task, starter, solution and checks: an update that changes it sends the step to review. */
  contentHash: z.string(),
});
export type Step = z.infer<typeof stepSchema>;

export const lessonSchema = z.object({
  id,
  title: z.string().min(1),
  order: z.number().int().min(0),
  /** The list's group heading, e.g. "2. Joins". */
  group: z.string().optional(),
  minutes: z.number().positive().optional(),
  /** 1 (nice to know) to 3 (asked in most interviews). */
  interviewWeight: z.number().int().min(1).max(3).default(2),
  topics: z.array(z.string()).default([]),
  concept: z.string().optional(),
  interview: z.string().optional(),
  /** True for the plugin's closing mini project. */
  project: z.boolean().default(false),
  steps: z.array(stepSchema).min(1),
});
export type Lesson = z.infer<typeof lessonSchema>;

export interface Plugin {
  manifest: PluginManifest;
  lessons: Lesson[];
  /** Every other file the runners may need (seed, lib, check lib, questions). */
  files: Record<string, string>;
}

/**
 * The step as one review variant asks it: its task, starter, solution, checks
 * and extra files, with the step's key, so progress stays on the step.
 */
export function withVariant(step: Step, variant: StepVariant | null | undefined): Step {
  if (!variant) return step;
  return {
    ...step,
    task: variant.task ?? step.task,
    starter: variant.starter,
    solution: variant.solution,
    checks: variant.checks ?? step.checks,
    extra: { ...step.extra, ...variant.extra },
  };
}

/**
 * Which variant a review shows: the first review uses the first variant, the
 * next the second, and so on, coming back to the step itself after the last.
 */
export function reviewVariant(step: Step, repetitions: number): StepVariant | null {
  if (!step.variants.length) return null;
  const i = Math.max(0, repetitions) % (step.variants.length + 1);
  return i < step.variants.length ? step.variants[i]! : null;
}

/** One line of a check result. The same shape for every kind of check. */
export const checkResultSchema = z.object({
  id: z.string(),
  label: z.string(),
  ok: z.boolean(),
  expected: z.string().optional(),
  got: z.string().optional(),
  message: z.string().optional(),
  info: z.string().optional(),
});
export type CheckResult = z.infer<typeof checkResultSchema>;

/** What the learner's code produced, for the output panel under the checks. */
export type RunOutput =
  | { type: 'table'; title?: string; fields: string[]; rows: (string | null)[][]; total: number }
  | { type: 'text'; tone: 'ok' | 'error' | 'info'; text: string }
  | { type: 'json'; title: string; status?: number; value: unknown }
  | { type: 'logs'; lines: string[] };

export interface CheckRun {
  /** Every check passed (and there was at least one). */
  passed: boolean;
  checks: CheckResult[];
  output: RunOutput[];
  /** The run was stopped: too slow, or the runner died. */
  stopped?: boolean;
  ms: number;
}

/** A step is passed when every check is green and there is at least one. */
export function allPassed(checks: CheckResult[]): boolean {
  return checks.length > 0 && checks.every((c) => c.ok);
}
