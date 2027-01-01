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

/** Tools a plugin may need (see `requires`): a fixed list the desktop knows how to look for. */
export const requirementSchema = z.enum(['dotnet-sdk-8', 'aws-emulator', 'dart-sdk-3']);
export type Requirement = z.infer<typeof requirementSchema>;

/** One setting of a plugin, kept on this computer (`requires`, `settings`). */
export const pluginSettingSchema = z.object({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/),
  label: z.string().min(1).max(80),
  description: z.string().max(400).optional(),
  default: z.string(),
  /** Ready values to pick from (the value is still editable). */
  options: z.array(z.object({ label: z.string().min(1).max(80), value: z.string() })).default([]),
});
export type PluginSetting = z.infer<typeof pluginSettingSchema>;

const id = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, 'Use lowercase letters, digits and dashes.')
  .max(60);

export const runtimeKindSchema = z.enum([
  'none',
  'wasm-sql',
  'wasm-js',
  'dom',
  'node',
  'remote-emulator',
]);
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
  /**
   * Words that make a skill someone else's although it names one of this
   * plugin's topics: "Tailwind CSS" is not the CSS plugin's subject, so an
   * interview prep keeps its own Tailwind lesson. Matched as whole words.
   */
  notFor: z.array(z.string().min(1).max(40)).optional(),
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
    /**
     * dom: how `styles.css` becomes CSS a browser reads. `tailwind`: Tailwind's
     * own compiler makes it from that file and the classes in the step's files.
     */
    styles: z.enum(['tailwind']).optional(),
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
  /**
   * Tools the plugin needs on this computer besides the Node helper (known ids
   * only, so a plugin can never make the desktop run a command of its choice):
   * `dotnet-sdk-8` (the .NET 8 SDK on PATH), `aws-emulator` (an AWS emulator
   * reachable at the plugin's `endpoint` setting), `dart-sdk-3` (Dart 3.0 or newer on
   * PATH, its own SDK or the one inside Flutter). The library shows a missing
   * one ("Needs the .NET 8 SDK", with a link) and `plugins:verify` skips the
   * plugin where it is missing.
   */
  requires: z.array(requirementSchema).optional(),
  /**
   * Settings the learner can change on this computer (e.g. the AWS emulator's
   * endpoint). The desktop keeps them in `<plugin root>/settings.json`, which
   * the plugin's harness reads; a missing key means its default.
   */
  settings: z.array(pluginSettingSchema).optional(),
  /**
   * node: a project folder the learner can open in VS Code (Next.js). Its
   * template is this folder of the plugin; the desktop and the harness copy it
   * to `<plugin root>/workspace/` (missing files only), and the harness checks
   * the step's files there.
   */
  workspace: z.string().optional(),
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
 * - `tests`: the step's `tests.json`, a list of named tests, each with its own
 *   time limit (wasm-js; the missions plugin). See `stepTestSchema`.
 */
export const checkSpecSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('result'), ordered: z.boolean().default(false) }),
  z.object({ type: z.literal('script') }),
  z.object({ type: z.literal('lib') }),
  z.object({ type: z.literal('tests') }),
]);
export type CheckSpec = z.infer<typeof checkSpecSchema>;

/**
 * One test of a `check: tests` step (`tests.json` is an array of them). The
 * learner's code runs first; then each test's `code` runs as statements (it
 * may `await`) with `equal(actual, expected)` at hand, and throws to fail.
 * - `setup` prepares data before the test's clock starts; what it declares with `var` is global.
 * - `limitMs` is how long `code` may take (1 s by default): past it the test
 *   is red ("Too slow"), and the tests after it are not run.
 * - `stretch` marks a harder goal (speed, usually): it runs only once every
 *   other test passes, and does not block the pass. Green, it earns a step
 *   with medals its silver (`loop/medals.ts`).
 */
export const stepTestSchema = z.object({
  name: z.string().min(1).max(200),
  code: z.string().min(1),
  setup: z.string().optional(),
  limitMs: z.number().int().min(50).max(30_000).optional(),
  stretch: z.boolean().optional(),
});
export type StepTest = z.infer<typeof stepTestSchema>;
export const stepTestsSchema = z.array(stepTestSchema).min(1);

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
  /** Its own checks.js (or tests.json); the step's when absent. */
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
  /** Script check source (`checks.js`) for `check: script`; the tests (`tests.json`) for `check: tests`. */
  checks: z.string().optional(),
  /** Extra values the plugin's library reads, e.g. GraphQL variables as JSON. */
  extra: z.record(z.string()).default({}),
  /**
   * Medals (bronze, silver, gold) for this step, as daily missions have:
   * bronze for a pass, silver with every stretch check green too, gold for
   * silver again three or more days later, from the starter and without help
   * (`loop/medals.ts`). Kept on the server with the step's progress.
   */
  medals: z.boolean().optional(),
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
  /** A harder goal (silver): it does not block the pass. */
  stretch: z.boolean().optional(),
  /** How long the check took, when its time counts (a stretch goal on speed). */
  ms: z.number().optional(),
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

/**
 * A step is passed when every check is green and there is at least one.
 * Stretch checks (a harder goal) don't count: see `stretchPassed`.
 */
export function allPassed(checks: CheckResult[]): boolean {
  const required = checks.filter((c) => !c.stretch);
  return required.length > 0 && required.every((c) => c.ok);
}

/** Passed, and every stretch check is green too (there may be none). */
export function stretchPassed(checks: CheckResult[]): boolean {
  return allPassed(checks) && checks.filter((c) => c.stretch).every((c) => c.ok);
}
