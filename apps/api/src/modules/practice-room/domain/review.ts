/**
 * The after-call review's "weakest topics": the topics whose graded answers
 * scored lowest on average, below 7 of 10, weakest first.
 */

export interface GradedTopic {
  topic: string;
  score: number | null;
}

export interface WeakTopic {
  topic: string;
  /** One decimal. */
  averageScore: number;
  questions: number;
}

export function weakestTopics(exchanges: readonly GradedTopic[], limit = 3): WeakTopic[] {
  const byTopic = new Map<string, { label: string; total: number; count: number }>();
  for (const e of exchanges) {
    if (e.score === null) continue;
    const label = e.topic.trim() || 'Other';
    const key = label.toLowerCase();
    const entry = byTopic.get(key) ?? { label, total: 0, count: 0 };
    entry.total += e.score;
    entry.count += 1;
    byTopic.set(key, entry);
  }
  return [...byTopic.values()]
    .map((t) => ({
      topic: t.label,
      averageScore: Math.round((t.total / t.count) * 10) / 10,
      questions: t.count,
    }))
    .filter((t) => t.averageScore < 7)
    .sort((a, b) => a.averageScore - b.averageScore || b.questions - a.questions)
    .slice(0, limit);
}
