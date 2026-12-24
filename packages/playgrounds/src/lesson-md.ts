/**
 * `lesson.md`: a small front matter, optional lesson-level `## concept` and
 * `## interview`, then one `## step <id>` block per step.
 *
 * ```markdown
 * ---
 * id: windows
 * title: Window functions
 * order: 5
 * minutes: 18
 * interviewWeight: 3
 * ---
 * ## step row-number
 * title: ROW_NUMBER per group
 * kind: code
 * lang: sql
 * check: result ordered
 *
 * ### concept
 * …
 * ### interview
 * …
 * ### task
 * …
 * ### hints
 * 1. Weakest hint first.
 * 2. A stronger one. Continuation lines are indented by three spaces.
 * ```
 *
 * Section names are lowercase and exact (`### concept`, not `### Concept`),
 * so a lesson's own `### Frames` heading stays part of the text.
 */

export type FrontValue = string | number | boolean | string[];

export interface ParsedStepBlock {
  id: string;
  meta: Record<string, FrontValue>;
  sections: Record<string, string>;
}

export interface ParsedLesson {
  meta: Record<string, FrontValue>;
  sections: Record<string, string>;
  steps: ParsedStepBlock[];
}

export const LESSON_SECTIONS = ['concept', 'interview'] as const;
export const STEP_SECTIONS = [
  'concept',
  'interview',
  'task',
  'hints',
  'why',
  'prompt',
  'choices',
] as const;

export class LessonFormatError extends Error {
  constructor(
    readonly file: string,
    message: string,
  ) {
    super(`${file}: ${message}`);
    this.name = 'LessonFormatError';
  }
}

function parseValue(raw: string): FrontValue {
  const v = raw.trim();
  if (v.startsWith('[') && v.endsWith(']')) {
    const inner = v.slice(1, -1).trim();
    return inner ? inner.split(',').map((s) => unquote(s.trim())) : [];
  }
  if (v === 'true' || v === 'false') return v === 'true';
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return unquote(v);
}

function unquote(v: string): string {
  if (v.length >= 2 && ((v[0] === '"' && v.endsWith('"')) || (v[0] === "'" && v.endsWith("'")))) {
    return v.slice(1, -1);
  }
  return v;
}

/** `key: value` lines; blank lines and `#` comments are skipped. */
export function parseKeyValues(text: string, file: string): Record<string, FrontValue> {
  const out: Record<string, FrontValue> = {};
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const m = /^([A-Za-z][\w.]*):\s*(.*)$/.exec(t);
    if (!m) throw new LessonFormatError(file, `expected "key: value", got "${t}"`);
    out[m[1]!] = parseValue(m[2]!);
  }
  return out;
}

function trimBlank(text: string): string {
  return text.replace(/^\s*\n/, '').replace(/\s+$/, '');
}

export function parseLessonMd(source: string, file = 'lesson.md'): ParsedLesson {
  const text = source.replace(/\r\n/g, '\n');
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!fm) throw new LessonFormatError(file, 'starts with a --- front matter block');
  const meta = parseKeyValues(fm[1]!, file);
  const body = text.slice(fm[0].length);

  const lines = body.split('\n');
  const sections: Record<string, string> = {};
  const steps: ParsedStepBlock[] = [];
  let lessonSection: string | null = null;
  let step: ParsedStepBlock | null = null;
  let stepSection: string | null = null;
  let buffer: string[] = [];
  let stepMeta: string[] = [];

  const flush = () => {
    const content = trimBlank(buffer.join('\n'));
    if (step && stepSection) step.sections[stepSection] = content;
    else if (!step && lessonSection) sections[lessonSection] = content;
    else if (content.trim()) {
      throw new LessonFormatError(file, `text outside a section: "${content.trim().slice(0, 40)}"`);
    }
    buffer = [];
  };
  const finishStep = () => {
    if (!step) return;
    flush();
    steps.push(step);
  };

  for (const line of lines) {
    const stepHead = /^## step ([a-z0-9][a-z0-9-]*)\s*$/.exec(line);
    const lessonHead = /^## ([a-z]+)\s*$/.exec(line);
    const stepSecHead = /^### ([a-z]+)\s*$/.exec(line);
    if (stepHead) {
      if (step) {
        if (!stepSection) step.meta = parseKeyValues(stepMeta.join('\n'), file);
        finishStep();
      } else flush();
      step = { id: stepHead[1]!, meta: {}, sections: {} };
      stepSection = null;
      stepMeta = [];
      continue;
    }
    if (!step && lessonHead && (LESSON_SECTIONS as readonly string[]).includes(lessonHead[1]!)) {
      flush();
      lessonSection = lessonHead[1]!;
      continue;
    }
    if (step && stepSecHead && (STEP_SECTIONS as readonly string[]).includes(stepSecHead[1]!)) {
      if (!stepSection) step.meta = parseKeyValues(stepMeta.join('\n'), file);
      else flush();
      stepSection = stepSecHead[1]!;
      continue;
    }
    if (step && !stepSection) stepMeta.push(line);
    else buffer.push(line);
  }
  if (step) {
    if (!stepSection) step.meta = parseKeyValues(stepMeta.join('\n'), file);
    finishStep();
  } else flush();

  const seen = new Set<string>();
  for (const s of steps) {
    if (seen.has(s.id)) throw new LessonFormatError(file, `two steps have the id "${s.id}"`);
    seen.add(s.id);
  }
  return { meta, sections, steps };
}

/** A `### hints` section: `1. …` items, continuation lines indented by three spaces. */
export function parseHints(section: string | undefined): string[] {
  if (!section?.trim()) return [];
  const items: string[][] = [];
  for (const line of section.split('\n')) {
    const m = /^\d+\.\s(.*)$/.exec(line);
    if (m) items.push([m[1]!]);
    else if (items.length) items[items.length - 1]!.push(line.replace(/^ {1,3}/, ''));
    else items.push([line]);
  }
  return items.map((lines) => trimBlank(lines.join('\n'))).filter((h) => h.trim());
}

/** Writes hints back in the `### hints` shape (the converters use it). */
export function formatHints(hints: string[]): string {
  return hints
    .map((h, i) =>
      `${i + 1}. ${h
        .split('\n')
        .map((l, j) => (j === 0 || !l ? l : `   ${l}`))
        .join('\n')}`.trimEnd(),
    )
    .join('\n');
}
