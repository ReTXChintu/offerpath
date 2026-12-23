import { planLessonMerge, techWords } from './lesson-merge.js';

const t = (topic: string) => ({ topic, why: 'w', covers: 'c', familiarity: 'NEW' });
const learned = new Date('2026-12-23T08:00:00Z');

describe('listing the lessons again', () => {
  const old = [
    { id: 'js', topic: 'JavaScript and TypeScript', learnedAt: null },
    { id: 'react', topic: 'React.js and Next.js', learnedAt: learned },
    { id: 'db', topic: 'MongoDB and SQL Databases', learnedAt: null },
    { id: 'git', topic: 'Git and Version Control', learnedAt: learned },
    { id: 'arch', topic: 'Enterprise Application Architecture', learnedAt: null },
    { id: 'old', topic: 'Blockchain', learnedAt: null },
  ];
  const topics = [
    t('JavaScript'),
    t('TypeScript'),
    t('React'),
    t('Next.js'),
    t('MongoDB'),
    t('PostgreSQL and SQL'),
    t('ORMs and ODMs (Prisma, TypeORM, Mongoose)'),
    t('Git'),
    t('Software architecture'),
  ];
  const questions = [
    {
      id: 'q1',
      lessonId: 'js',
      topic: 'Scope',
      question: 'Explain let, const and var in JavaScript.',
    },
    { id: 'q2', lessonId: 'js', topic: 'Generics', question: 'How do TypeScript generics help?' },
    {
      id: 'q3',
      lessonId: 'react',
      topic: 'Rendering',
      question: 'When does Next.js render on the server?',
    },
    { id: 'q4', lessonId: 'git', topic: 'Rebase', question: 'Rebase or merge?' },
  ];
  const plan = planLessonMerge(old, topics, questions);

  it('keeps a lesson that is still one lesson, with its row', () => {
    expect(plan.keep.map((k) => [k.oldId, k.topic.topic])).toEqual([
      ['git', 'Git'],
      ['arch', 'Software architecture'],
    ]);
  });

  it('splits a joined lesson, passing on its learned mark and moving each question to its part', () => {
    const made = Object.fromEntries(plan.create.map((c) => [c.topic.topic, c]));
    expect(made['React']!.learnedAt).toEqual(learned);
    expect(made['Next.js']!.learnedAt).toEqual(learned);
    expect(made['JavaScript']!.learnedAt).toBeNull();
    const to = Object.fromEntries(plan.moves.map((m) => [m.questionId, m.to]));
    expect(to.q1).toBe(made['JavaScript']!.key);
    expect(to.q2).toBe(made['TypeScript']!.key);
    expect(to.q3).toBe(made['Next.js']!.key);
    expect(to.q4).toBeUndefined();
  });

  it('adds what is new, and removes only old lessons with no progress left', () => {
    expect(plan.create.map((c) => c.topic.topic)).toContain(
      'ORMs and ODMs (Prisma, TypeORM, Mongoose)',
    );
    expect(plan.remove.sort()).toEqual(['db', 'js', 'old', 'react']);
    expect(plan.leftover).toEqual([]);
  });

  it('reads technology names from lesson titles', () => {
    expect([...techWords('React.js and Next.js')]).toEqual(['react', 'next']);
    expect([...techWords('AI Integration and AI-Powered Applications')]).toEqual([
      'ai',
      'integration',
    ]);
  });

  it('keeps the learned mark when two lessons become one', () => {
    const merged = planLessonMerge(
      [
        { id: 'a', topic: 'Scalable web application design', learnedAt: null },
        { id: 'b', topic: 'Enterprise Application Architecture', learnedAt: learned },
      ],
      [t('Scalable web application architecture')],
      [],
    );
    expect(merged.create[0]!.learnedAt).toEqual(learned);
  });
});
