/**
 * Which of Learn's technologies a "Learn first" lesson is about, from its
 * topic ("Node.js and Express.js" → Node.js). Names are compared as words,
 * case and punctuation aside; a few common short forms count too ("SQL" for
 * PostgreSQL, "architecture" for Software Architecture).
 */

const ALIASES: Record<string, string[]> = {
  postgresql: ['sql', 'postgres'],
  nodejs: ['node'],
  'software-architecture': ['architecture'],
  'system-design': ['system design', 'scalability'],
  'github-actions': ['ci cd', 'cicd'],
};

const words = (s: string) =>
  ` ${s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;

export function matchTechnologies<T extends { name: string; slug: string }>(
  topic: string,
  catalogue: readonly T[],
): T[] {
  const said = words(topic);
  return catalogue.filter((t) =>
    [t.name, ...(ALIASES[t.slug] ?? [])].some((n) => said.includes(words(n))),
  );
}
