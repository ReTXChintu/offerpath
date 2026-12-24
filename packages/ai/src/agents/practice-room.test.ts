import { describe, expect, it } from 'vitest';

import { roomHintsAgent, roomHintsSchema, type RoomHintsInput } from './practice-room.agent.js';

const input: RoomHintsInput = {
  question: 'How does indexing speed up a query?',
  role: 'Backend engineer',
  company: 'Acme',
  jobDescription: null,
  technologies: ['PostgreSQL'],
  resume: 'Built a payments ledger on PostgreSQL.',
};

describe('practice room hints', () => {
  it('asks for key points, never a script, on the fast model', () => {
    const prompt = roomHintsAgent.buildPrompt(input);
    expect(prompt.model).toBe('fast');
    const system = prompt.messages[0]!.content;
    expect(system).toContain('3 to 5 key points');
    expect(system).toContain('never a script');
    expect(system).toContain('Never invent experience');
  });

  it('gives the CV and the question', () => {
    const user = roomHintsAgent.buildPrompt(input).messages[1]!.content;
    expect(user).toContain('payments ledger');
    expect(user).toContain('Question: How does indexing speed up a query?');
    expect(user).toContain('Role: Backend engineer at Acme');
  });

  it('keeps at most five points and accepts small talk with none', () => {
    const many = roomHintsSchema.parse({
      isQuestion: true,
      topic: 'Indexes',
      keyPoints: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    });
    expect(many.keyPoints).toHaveLength(5);
    const chat = roomHintsSchema.parse({ isQuestion: false, topic: 'Small talk', keyPoints: [] });
    expect(chat.keyPoints).toEqual([]);
  });
});
