/** One check of the user's code. `code` runs after it, with `equal` at hand. */
export interface MissionTest {
  name: string;
  /** Statements; may `await`. Throw (or call `equal`) to fail. */
  code: string;
  /** Prepares data before the clock starts; what it declares is global. */
  setup?: string;
  /** How long `code` may take. */
  limitMs?: number;
}

/**
 * A 10-15 minute problem from one of the user's own apps. The story comes
 * first; the idea behind it is only named once it's solved, or when asked.
 */
export interface Mission {
  id: string;
  /** Which app it comes from. */
  app: string;
  title: string;
  minutes: number;
  kind: 'BUILD' | 'FIX';
  /** What happened, in two or three sentences. */
  story: string;
  task: string;
  starter: string;
  /** All green: bronze. */
  tests: MissionTest[];
  /** Green as well: silver. */
  silver: { goal: string; test: MissionTest };
  /** From a nudge to nearly the answer. */
  hints: [string, string, string];
  /** The idea, shown on request or after solving. Markdown. */
  concept: { name: string; lesson: string; interview: string };
  /** Passes bronze but not silver (checked by the tests). */
  firstTry: string;
  /** Passes both (checked by the tests, shown only after solving). */
  solution: string;
}

export interface TestResult {
  name: string;
  passed: boolean;
  ms: number;
  error?: string;
}

export interface RunResult {
  /** The code itself didn't load (a typo, usually while typing). */
  loadError?: string;
  tests: TestResult[];
  silver: TestResult | null;
  logs: string[];
}
