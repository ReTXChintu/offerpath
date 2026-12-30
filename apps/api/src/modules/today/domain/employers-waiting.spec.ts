import { deadlineIn, dueSoon, employerReminder, employersWaiting } from './employers-waiting';

const ZONE = 'Asia/Kolkata';
const NOW = new Date('2026-12-30T04:00:00Z');

let n = 0;
const reply = (kind: string, foundAt: string, summary = '', more: object = {}) => ({
  id: `r${++n}`,
  kind,
  foundAt,
  summary,
  subject: 'Hello',
  from: 'hr@x.com',
  folder: 'INBOX',
  ...more,
});
const item = (company: string, replies: object[], status = 'APPLIED') => ({
  application: { id: company, status, replies },
  job: { company, title: 'Developer' },
});
const waiting = (items: ReturnType<typeof item>[], done: string[] = []) =>
  employersWaiting(items, new Set(done), NOW, ZONE);

describe('deadlineIn', () => {
  const found = new Date('2026-12-29T01:00:00Z');
  it('reads a stated deadline as the end of that day', () => {
    expect(deadlineIn('Takes about 2 hours. It is due Monday, Jan 4.', found, ZONE)).toEqual(
      new Date('2027-01-04T18:29:00Z'),
    );
    expect(
      deadlineIn('The deadline is Tue, Oct 20, 2026, 05:30 GMT.', found, ZONE)?.toISOString(),
    ).toBe('2026-10-20T18:29:00.000Z');
    expect(deadlineIn('Reply by 3rd January, please.', found, 'UTC')).toEqual(
      new Date('2027-01-03T23:59:00Z'),
    );
  });

  it('is null without one', () => {
    for (const text of [
      'No deadline is given.',
      'No deadline is given. Sent on Oct 4.',
      'A repeat of the earlier Oct 30–Nov 1 reminders; no deadline stated.',
      'It cannot go forward until it is complete.',
      '',
    ])
      expect(deadlineIn(text, found, ZONE)).toBeNull();
  });
});

describe('employersWaiting', () => {
  it('lists requests by deadline, then the newest, and older ones last', () => {
    const list = waiting([
      item('Brillio', [reply('QUESTION', '2026-09-28T21:00:00Z')]),
      item('Cutshort', [reply('QUESTION', '2026-12-22T14:00:00Z')]),
      item('Euphoric', [reply('QUESTION', '2026-12-29T01:00:00Z')]),
      item('Zorba', [reply('ASSESSMENT', '2026-12-29T01:00:00Z', 'It is due Monday, Jan 4.')]),
      item('Acme', [reply('ACKNOWLEDGEMENT', '2026-12-29T01:00:00Z')]),
    ]);
    expect(list.map((w) => [w.company, w.older])).toEqual([
      ['Zorba', false],
      ['Euphoric', false],
      ['Cutshort', false],
      ['Brillio', true],
    ]);
  });

  it('is one entry per application, with its newest email', () => {
    const [w] = waiting([
      item('Infosys', [
        reply('QUESTION', '2026-12-20T10:00:00Z', 'first'),
        reply('QUESTION', '2026-12-28T10:00:00Z', 'second', { folder: 'SPAM' }),
      ]),
    ]);
    expect(w).toMatchObject({ summary: 'second', emails: 2, inSpam: true });
    expect(w!.replyIds).toHaveLength(2);
  });

  it('is settled by an interview with a time, a rejection or a closed application', () => {
    const ask = () => reply('ASSESSMENT', '2026-12-22T14:00:00Z');
    expect(
      waiting([
        item(
          'Gravity',
          [
            ask(),
            reply('INTERVIEW', '2026-12-28T18:00:00Z', '', { interviewAt: '2026-12-28T11:00:00Z' }),
          ],
          'INTERVIEW',
        ),
        item('No', [ask(), reply('REJECTION', '2026-12-28T18:00:00Z')]),
        item('Closed', [ask()], 'REJECTED'),
      ]),
    ).toEqual([]);
    // A call to pick a time is still theirs to answer.
    expect(waiting([item('Pick', [reply('INTERVIEW', '2026-12-28T18:00:00Z')])])).toHaveLength(1);
  });

  it('leaves when done, and a newer request opens it again', () => {
    const first = reply('QUESTION', '2026-12-27T10:00:00Z');
    expect(waiting([item('A', [first])], [first.id])).toEqual([]);
    const again = reply('QUESTION', '2026-12-29T10:00:00Z');
    expect(waiting([item('A', [first, again])], [first.id])[0]!.replyIds).toEqual([again.id]);
  });

  it('keeps a just missed deadline in sight, then puts it with the older ones', () => {
    const due = (replyBy: string) =>
      waiting([item('A', [reply('ASSESSMENT', '2026-12-20T10:00:00Z', '', { replyBy })])])[0]!;
    expect(due('2026-12-29T18:29:00Z')).toMatchObject({ overdue: true, older: false });
    expect(due('2026-12-20T18:29:00Z')).toMatchObject({ overdue: true, older: true });
  });

  it('copes with documents it does not expect', () => {
    expect(
      waiting([
        { application: { id: 'x', status: 'APPLIED' }, job: {} },
        item('B', [null as unknown as object, { kind: 'QUESTION' }]),
      ] as ReturnType<typeof item>[]),
    ).toEqual([]);
  });
});

describe('reminders', () => {
  const zorba = item('Zorba', [
    reply('ASSESSMENT', '2026-12-29T01:00:00Z', 'It is due Monday, Jan 4.'),
  ]);
  const old = item('Brillio', [reply('QUESTION', '2026-09-28T21:00:00Z')]);

  it('names one employer, or counts several', () => {
    expect(employerReminder(waiting([zorba, old]), ZONE)).toEqual({
      title: 'Zorba is waiting for you',
      body: 'Zorba sent you a test or task, due Monday 4 January. Mark it done once you have answered.',
      applicationId: 'Zorba',
    });
    const two = employerReminder(
      waiting([zorba, item('Euphoric', [reply('QUESTION', '2026-12-29T01:00:00Z')])]),
      ZONE,
    );
    expect(two).toMatchObject({ title: '2 employers are waiting for you', applicationId: null });
  });

  it('says nothing about older ones', () => {
    expect(employerReminder(waiting([old]), ZONE)).toBeNull();
  });

  it('knows what is due tonight or tomorrow', () => {
    expect(dueSoon(waiting([zorba]), NOW)).toEqual([]);
    expect(dueSoon(waiting([zorba]), new Date('2027-01-03T12:30:00Z'))).toHaveLength(1);
  });
});
