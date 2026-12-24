import type { Lesson, Plugin, PluginManifest, Step, StepKind } from './format';

/**
 * Learn on the phone (plan phase 7): a plugin's reading content in one JSON,
 * made when the plugins are built and served by the API. The phone has no
 * runner and no editor, so code steps become **read and predict**: short
 * questions made from the step's own starter and solution, which need no
 * runner and no AI.
 *
 * - `wrong-line`: the starter is a full attempt that differs from the
 *   solution in one line. "Which line is wrong?" The fix is the solution's
 *   line, so it is shown only behind the solution gate.
 * - `fill-gap`: the solution with its key line blanked out (a line the
 *   learner had to write), and that line among lines from other steps of the
 *   same plugin. It shows most of the solution, so the phone opens it behind
 *   the same gate as the desktop's solution (a hint first, or "show it
 *   anyway"), and freely once the step is passed.
 *
 * "What does this return?" needs the solution's output, which needs a runner:
 * not made here.
 */
export type PhoneQuestionKind = 'wrong-line' | 'fill-gap';

export interface PhoneQuestion {
  kind: PhoneQuestionKind;
  prompt: string;
  /** The code to read; a fill-gap has `____` where the missing line was. */
  code: string;
  lang?: string;
  choices: string[];
  /** The right choice's index. */
  answer: number;
  /** Shown after answering. A wrong-line's fix lives here, behind the gate. */
  explain: string;
  /** It shows most of the solution: only behind the solution gate, or after a pass. */
  showsSolution: boolean;
}

export interface PhoneStep {
  id: string;
  key: string;
  title: string;
  kind: StepKind;
  lang?: string;
  minutes?: number;
  concept?: string;
  interview?: string;
  task?: string;
  /** Raw plugin hints; the API passes them through the tutor policy's `enforceNoCode`. */
  hints: string[];
  why?: string;
  prompt?: string;
  keyPoints: string[];
  /** A plugin's own predict step. */
  choices: string[];
  answer?: number;
  /** A code step's starter (it is open on the desktop too). The solution is not sent. */
  starter?: string;
  contentHash: string;
  predict: PhoneQuestion[];
}

export interface PhoneLesson {
  id: string;
  title: string;
  order: number;
  minutes?: number;
  interviewWeight: number;
  topics: string[];
  project: boolean;
  concept?: string;
  interview?: string;
  steps: PhoneStep[];
}

export interface InterviewQuestion {
  /** The `##` heading it sits under, when there is one. */
  group?: string;
  question: string;
  answer: string;
}

export interface PhoneContent {
  pluginId: string;
  version: string;
  title: string;
  summary: string;
  topics: string[];
  offline: boolean;
  phone: PluginManifest['phone'];
  lessons: PhoneLesson[];
  questions: InterviewQuestion[];
}

const COMMENT = /^\s*(--|\/\/|#(?!\w)|\/\*|\*)/;
const norm = (line: string) => line.trim().replace(/\s+/g, ' ');
const isCode = (line: string) => line.trim() !== '' && !COMMENT.test(line);
const hasTodo = (code: string) => /\bTODO\b/.test(code);
/** A line that makes sense on its own: not just a bracket, and not one that opens a block. */
const readable = (n: string) => !/^[)\]}];?,?$/.test(n) && !/([({[`]|=>)$/.test(n);

/** A small stable number from a string (FNV-1a), for choosing and shuffling without randomness. */
function seedOf(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** Puts the right choice at a place chosen by the seed; returns the choices and its index. */
function place(
  right: string,
  others: string[],
  seed: number,
): { choices: string[]; answer: number } {
  const answer = seed % (others.length + 1);
  const choices = [...others];
  choices.splice(answer, 0, right);
  return { choices, answer };
}

/** "Which line is wrong?": only when the starter is a full attempt one line away from the solution. */
export function wrongLineQuestion(step: Step): PhoneQuestion | null {
  const { starter, solution } = step;
  if (!starter || !solution || hasTodo(starter)) return null;
  const s = starter.replace(/\s+$/, '').split('\n');
  const t = solution.replace(/\s+$/, '').split('\n');
  const sCode = s.map((line, i) => ({ line, i })).filter((x) => isCode(x.line));
  const tCode = t.filter(isCode);
  if (sCode.length !== tCode.length || sCode.length < 2) return null;
  const diffs = sCode
    .map((x, n) => ({ ...x, fix: tCode[n]! }))
    .filter((x) => norm(x.line) !== norm(x.fix));
  if (diffs.length !== 1) return null;
  const wrong = diffs[0]!;
  // Up to four lines to choose from: the wrong one and its neighbours.
  const pos = sCode.findIndex((x) => x.i === wrong.i);
  const from = Math.max(0, Math.min(pos - 1, sCode.length - 4));
  const window = sCode.slice(from, from + 4);
  const choices = window.map((x) => x.line.trim());
  if (new Set(choices.map(norm)).size !== choices.length) return null;
  return {
    kind: 'wrong-line',
    prompt: 'This code does not do the task yet. Which line is wrong?',
    code: s.join('\n'),
    lang: step.lang,
    choices,
    answer: window.findIndex((x) => x.i === wrong.i),
    explain: `Line ${wrong.i + 1} should be:\n${wrong.fix.trim()}`,
    showsSolution: false,
  };
}

/** The line a learner had to write: in the solution, not in the starter; the longest readable one. */
function keyLine(step: Step): { index: number; line: string } | null {
  const solution = step.solution;
  if (!solution) return null;
  const starter = new Set((step.starter ?? '').split('\n').map(norm));
  const lines = solution.replace(/\s+$/, '').split('\n');
  let best: { index: number; line: string } | null = null;
  lines.forEach((line, index) => {
    const n = norm(line);
    if (!isCode(line) || starter.has(n) || n.length < 6 || n.length > 90) return;
    if (!readable(n)) return;
    if (!best || n.length > norm(best.line).length) best = { index, line };
  });
  return best;
}

/** "Which line fills the gap?": the key line among lines from the plugin's other solutions. */
export function fillGapQuestion(step: Step, others: Step[]): PhoneQuestion | null {
  const key = keyLine(step);
  if (!key || !step.solution) return null;
  const right = norm(key.line);
  const first = right.split(/[\s(]/)[0]!.toUpperCase();
  const seen = new Set([right]);
  const pool: { line: string; score: number }[] = [];
  for (const o of others) {
    if (o.key === step.key || o.lang !== step.lang || !o.solution) continue;
    for (const line of o.solution.split('\n')) {
      const n = norm(line);
      if (!isCode(line) || seen.has(n) || n.length < 6 || n.length > 90) continue;
      if (!readable(n)) continue;
      seen.add(n);
      // Lines that start like the right one make the better distractors.
      const like = n.split(/[\s(]/)[0]!.toUpperCase() === first ? 0 : 1;
      pool.push({ line: n, score: like * 1_000_000 + (seedOf(step.key + n) % 1_000_000) });
    }
  }
  if (pool.length < 2) return null;
  const distractors = pool
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((p) => p.line);
  const lines = step.solution.replace(/\s+$/, '').split('\n');
  const indent = key.line.match(/^\s*/)?.[0] ?? '';
  lines[key.index] = `${indent}____`;
  const { choices, answer } = place(right, distractors, seedOf(step.key));
  return {
    kind: 'fill-gap',
    prompt: 'One line is missing from the answer. Which line fills the gap?',
    code: lines.join('\n'),
    lang: step.lang,
    choices,
    answer,
    explain: `The missing line is line ${key.index + 1}.`,
    showsSolution: true,
  };
}

/** `questions.md`: `## Group`, then `### Question` with its answer below. */
export function parseInterviewQuestions(md: string): InterviewQuestion[] {
  const out: InterviewQuestion[] = [];
  let group: string | undefined;
  let current: InterviewQuestion | null = null;
  const flush = () => {
    if (current) {
      current.answer = current.answer.trim();
      if (current.answer) out.push(current);
    }
    current = null;
  };
  for (const line of md.replace(/\r\n/g, '\n').split('\n')) {
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    const h3 = /^###\s+(.+?)\s*$/.exec(line);
    if (h2 && !h3) {
      flush();
      group = h2[1];
    } else if (h3) {
      flush();
      current = {
        ...(group ? { group } : {}),
        question: h3[1]!.replace(/^\d+\.\s+/, ''),
        answer: '',
      };
    } else if (current) {
      (current as InterviewQuestion).answer += `${line}\n`;
    }
  }
  flush();
  return out;
}

function phoneStep(step: Step, all: Step[]): PhoneStep {
  const code = step.kind === 'code' || step.kind === 'files' || step.kind === 'project';
  const predict = code
    ? [wrongLineQuestion(step), fillGapQuestion(step, all)].filter(
        (q): q is PhoneQuestion => q !== null,
      )
    : [];
  return {
    id: step.id,
    key: step.key,
    title: step.title,
    kind: step.kind,
    ...(step.lang ? { lang: step.lang } : {}),
    ...(step.minutes ? { minutes: step.minutes } : {}),
    ...(step.concept ? { concept: step.concept } : {}),
    ...(step.interview ? { interview: step.interview } : {}),
    ...(step.task ? { task: step.task } : {}),
    hints: step.hints,
    ...(step.why ? { why: step.why } : {}),
    ...(step.prompt ? { prompt: step.prompt } : {}),
    keyPoints: step.keyPoints,
    choices: step.choices,
    ...(step.answer !== undefined ? { answer: step.answer } : {}),
    ...(code && step.starter !== undefined ? { starter: step.starter } : {}),
    contentHash: step.contentHash,
    predict,
  };
}

function phoneLesson(lesson: Lesson, all: Step[]): PhoneLesson {
  return {
    id: lesson.id,
    title: lesson.title,
    order: lesson.order,
    ...(lesson.minutes ? { minutes: lesson.minutes } : {}),
    interviewWeight: lesson.interviewWeight,
    topics: lesson.topics,
    project: lesson.project,
    ...(lesson.concept ? { concept: lesson.concept } : {}),
    ...(lesson.interview ? { interview: lesson.interview } : {}),
    steps: lesson.steps.map((s) => phoneStep(s, all)),
  };
}

/** A plugin as the phone reads it: its lessons, the predict questions and the interview questions. */
export function phoneContent(plugin: Plugin): PhoneContent {
  const { manifest } = plugin;
  const all = plugin.lessons.flatMap((l) => l.steps);
  const questions = manifest.questions ? plugin.files[manifest.questions] : undefined;
  return {
    pluginId: manifest.id,
    version: manifest.version,
    title: manifest.title,
    summary: manifest.summary,
    topics: manifest.topics,
    offline: manifest.offline,
    phone: manifest.phone,
    lessons: plugin.lessons.map((l) => phoneLesson(l, all)),
    questions: questions ? parseInterviewQuestions(questions) : [],
  };
}
