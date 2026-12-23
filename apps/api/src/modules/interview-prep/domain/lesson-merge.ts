/**
 * Listing "Learn first" again without losing progress.
 *
 * The old lessons are matched to the new list by the technologies their
 * names share:
 * - one old lesson that is still one lesson (renamed or not) keeps its row:
 *   its written content, learned mark and practice section;
 * - an old lesson split into several ("React.js and Next.js" into "React"
 *   and "Next.js") gives each part its learned mark, and each of its
 *   practice questions (answered or not) moves to the part it is about;
 * - a new lesson that matches nothing (say "ORMs and ODMs") starts fresh;
 * - an old lesson that matches nothing is kept, at the end, while it holds
 *   progress (a learned mark or questions); otherwise it goes.
 */

export interface OldLesson {
  id: string;
  topic: string;
  learnedAt: Date | null;
}

export interface NewTopic {
  topic: string;
  why: string;
  covers: string;
  familiarity: string;
  area?: string | null;
}

export interface LessonQuestion {
  id: string;
  lessonId: string | null;
  topic: string;
  question: string;
}

export interface MergePlan {
  /** Old rows that stay, with their new place and wording. */
  keep: { oldId: string; order: number; topic: NewTopic }[];
  /** New rows; `key` names them for `moves`. */
  create: { key: string; order: number; topic: NewTopic; learnedAt: Date | null }[];
  /** Questions to move to a new row (by key). */
  moves: { questionId: string; to: string }[];
  /** Old rows that match nothing but hold progress: kept, after the new list. */
  leftover: { oldId: string; order: number }[];
  /** Old rows to delete (after their questions have moved). */
  remove: string[];
}

/** Words that say nothing about which technology it is. */
const GENERIC = new Set(
  'and the of for with in on to a an api apis database databases service services development developer application applications powered based version control enterprise modern web basics fundamentals'.split(
    ' ',
  ),
);

/** "React.js and Next.js" → {react, next}; "AI-Powered" → {ai}. */
export function techWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/\.js\b/g, '')
      .split(/[^a-z0-9#+]+/)
      .filter((w) => w.length > 1 && !GENERIC.has(w))
      .map((w) => (w === 'postgres' ? 'postgresql' : w)),
  );
}

const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

export function planLessonMerge(
  old: readonly OldLesson[],
  topics: readonly NewTopic[],
  questions: readonly LessonQuestion[],
): MergePlan {
  const oldWords = old.map((l) => techWords(l.topic));
  const newWords = topics.map((t) => techWords(t.topic));
  // Which new topics each old lesson became, and the reverse.
  const becameOf = old.map((_, i) =>
    topics.map((_, j) => j).filter((j) => overlap(oldWords[i]!, newWords[j]!) > 0),
  );
  const cameFrom = topics.map((_, j) =>
    old.map((_, i) => i).filter((i) => becameOf[i]!.includes(j)),
  );

  const plan: MergePlan = { keep: [], create: [], moves: [], leftover: [], remove: [] };
  const keptNew = new Set<number>();

  // One old lesson that is still one lesson keeps its row.
  old.forEach((lesson, i) => {
    const became = becameOf[i]!;
    if (became.length === 1 && cameFrom[became[0]!]!.length === 1) {
      const j = became[0]!;
      plan.keep.push({ oldId: lesson.id, order: j, topic: topics[j]! });
      keptNew.add(j);
    }
  });

  // Every other new topic is a new row; it inherits the learned mark of
  // the lesson(s) it was split from.
  topics.forEach((topic, j) => {
    if (keptNew.has(j)) return;
    const from = cameFrom[j]!.map((i) => old[i]!);
    // Learned when any lesson it comes from was: progress is never dropped.
    const learnedFrom = from.find((l) => l.learnedAt);
    plan.create.push({
      key: `new-${j}`,
      order: j,
      topic,
      learnedAt: learnedFrom?.learnedAt ?? null,
    });
  });

  // An old lesson split into parts: its questions go to the part they're about.
  old.forEach((lesson, i) => {
    const became = becameOf[i]!;
    if (became.length === 1 && keptNew.has(became[0]!)) return;
    const own = questions.filter((q) => q.lessonId === lesson.id);
    if (became.length === 0) {
      if (lesson.learnedAt || own.length > 0) {
        plan.leftover.push({ oldId: lesson.id, order: topics.length + plan.leftover.length });
      } else {
        plan.remove.push(lesson.id);
      }
      return;
    }
    for (const q of own) {
      const words = techWords(`${q.topic} ${q.question}`);
      let best = became[0]!;
      let bestScore = -1;
      for (const j of became) {
        const score = overlap(words, newWords[j]!);
        if (score > bestScore) {
          best = j;
          bestScore = score;
        }
      }
      plan.moves.push({ questionId: q.id, to: `new-${best}` });
    }
    plan.remove.push(lesson.id);
  });

  return plan;
}
