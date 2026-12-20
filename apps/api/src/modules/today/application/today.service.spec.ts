import { TodayService } from './today.service.js';

const question = { id: 'q1', question: 'Notice period?' };

function listed(status: string, pendingQuestions: unknown[] = []) {
  return {
    application: { id: status, status, pendingQuestions },
    job: { company: 'Acme', title: 'Developer' },
  };
}

describe('TodayService.huntTodos', () => {
  const todosFor = (items: unknown[]) =>
    TodayService.prototype.huntTodos.call(
      { hunt: { applications: async () => items } } as unknown as TodayService,
      'user',
    );

  it('lists only what still waits for the user, questions first', async () => {
    const todos = await todosFor([
      listed('MANUAL_ACTION_REQUIRED'),
      listed('READY_FOR_REVIEW'),
      listed('WAITING_FOR_USER', [question]),
    ]);
    expect(todos.map((t) => [t.action, t.questions])).toEqual([
      ['ANSWER', 1],
      ['APPROVE', 0],
      ['ACT', 0],
    ]);
  });

  it.each(['APPLIED', 'REJECTED', 'INTERVIEW', 'OFFER', 'WITHDRAWN', 'APPLYING', 'APPROVED'])(
    'ignores questions left on an application that is %s',
    async (status) => {
      expect(await todosFor([listed(status, [question])])).toEqual([]);
    },
  );
});
