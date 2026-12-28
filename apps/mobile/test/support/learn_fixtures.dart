/// Learn (playground plugins) replies shaped like the API's `LearnToday` and
/// `PhoneContent` (packages/playgrounds `loop/today.ts`, `phone.ts`).
library;

import 'fake_api.dart';
import 'review_fixtures.dart';

Map<String, Object?> learnTodayJson({int minutes = 12, List<Map<String, Object?>>? review, List<Map<String, Object?>>? routine}) => {
  'goalMinutes': 20,
  'today': {'date': '2026-12-24', 'minutes': minutes, 'steps': 1, 'goalMet': false},
  'streak': {'current': 9, 'freeDaysLeft': 1, 'metToday': false},
  'days': [
    for (var i = 0; i < 35; i++) {'date': '2026-11-${(i % 28 + 1).toString().padLeft(2, '0')}', 'minutes': i.isEven ? 20 : 0, 'steps': 1, 'goalMet': i.isEven},
  ],
  'routine': {
    'items':
        routine ??
        [
          {
            'kind': 'mission',
            'key': 'missions/campfire-wrong-episode/mission',
            'title': 'Every button plays the last episode',
            'minutes': 8,
            'target': {'pluginId': 'missions', 'lessonId': 'campfire-wrong-episode', 'stepId': 'mission'},
          },
          {
            'kind': 'continue',
            'key': 'sql/joins/count',
            'title': 'SQL · Joins, step 1 of 3',
            'minutes': 5,
            'target': {'pluginId': 'sql', 'lessonId': 'joins', 'stepId': 'count'},
          },
          {
            'kind': 'review',
            'key': 'review:sql/joins/read-me',
            'title': 'SQL · Read me',
            'minutes': 2,
            'detail': '1 weak spot due today',
            'target': {'pluginId': 'sql', 'lessonId': 'joins', 'stepId': 'read-me'},
          },
        ],
    'minutes': 7,
  },
  'review':
      review ??
      [
        {'pluginId': 'sql', 'lessonId': 'joins', 'stepId': 'count', 'title': 'SQL · Count with LEFT JOIN', 'reason': 'HINT', 'dueAt': '2026-12-24T00:00:00.000Z'},
      ],
  'plugins': [
    {
      'pluginId': 'sql',
      'title': 'SQL (PostgreSQL)',
      'summary': 'Joins and windows.',
      'phone': 'read-and-predict',
      'version': '1.0.0',
      'done': 4,
      'total': 48,
      'percent': 8,
      'next': {'pluginId': 'sql', 'lessonId': 'joins', 'stepId': 'count'},
    },
  ],
  'goal': {
    'kind': 'interview',
    'label': 'Gravity interview · 28 Dec',
    'skills': ['PostgreSQL', 'Kafka'],
    'readiness': [
      {'skill': 'PostgreSQL', 'percent': 8, 'covered': true},
      {'skill': 'Kafka', 'percent': 0, 'covered': false},
    ],
  },
  'totals': {'stepsDone': 4, 'stepsTotal': 48, 'firstTryPercent': 75, 'minutesThisWeek': 52},
};

const countStarter = 'SELECT c.name, COUNT(*)\nFROM categories c\nLEFT JOIN products p\n  ON p.category_id = c.id\nGROUP BY c.name;';

Map<String, Object?> sqlContentJson() => {
  'pluginId': 'sql',
  'version': '1.0.0',
  'title': 'SQL (PostgreSQL)',
  'summary': 'Joins and windows.',
  'topics': ['sql'],
  'offline': true,
  'phone': 'read-and-predict',
  'lessons': [
    {
      'id': 'joins',
      'title': 'Joins',
      'order': 2,
      'interviewWeight': 3,
      'topics': ['sql'],
      'project': false,
      'steps': [
        {
          'id': 'count',
          'key': 'joins/count',
          'title': 'Count with LEFT JOIN',
          'kind': 'code',
          'lang': 'sql',
          'minutes': 5,
          'concept': 'A **LEFT JOIN** keeps every row on the left.',
          'interview': 'COUNT(*) counts rows; COUNT of a column skips NULLs.',
          'task': 'Show every category with its number of products.',
          'hints': ['Think about what COUNT(*) counts.', 'Count a column of the right table.'],
          'keyPoints': [],
          'choices': [],
          'starter': countStarter,
          'contentHash': 'h-count',
          'predict': [
            {
              'kind': 'wrong-line',
              'prompt': 'This code does not do the task yet. Which line is wrong?',
              'code': countStarter,
              'lang': 'sql',
              'choices': ['SELECT c.name, COUNT(*)', 'FROM categories c', 'LEFT JOIN products p', 'ON p.category_id = c.id'],
              'answer': 0,
              'explain': 'Line 1 should be:\nSELECT c.name, COUNT(p.id)',
              'showsSolution': false,
            },
            {
              'kind': 'fill-gap',
              'prompt': 'One line is missing from the answer. Which line fills the gap?',
              'code': '____\nFROM categories c\nLEFT JOIN products p\n  ON p.category_id = c.id\nGROUP BY c.name;',
              'lang': 'sql',
              'choices': ['SELECT name FROM customers;', 'SELECT c.name, COUNT(p.id)', 'SELECT c.name, SUM(total)'],
              'answer': 1,
              'explain': 'The missing line is line 1.',
              'showsSolution': true,
            },
          ],
        },
        {
          'id': 'read-me',
          'key': 'joins/read-me',
          'title': 'Read me',
          'kind': 'read',
          'concept': 'Joins match rows by a key.',
          'hints': [],
          'keyPoints': [],
          'choices': [],
          'contentHash': 'h-read',
          'predict': [],
        },
        {
          'id': 'guess',
          'key': 'joins/guess',
          'title': 'Guess the rows',
          'kind': 'predict',
          'task': 'How many rows does an INNER JOIN return here?',
          'hints': [],
          'keyPoints': [],
          'choices': ['3', '5'],
          'answer': 1,
          'contentHash': 'h-guess',
          'predict': [],
        },
      ],
    },
  ],
  'questions': [
    {'group': 'Joins', 'question': 'What is a LEFT JOIN?', 'answer': 'All rows from the left, NULLs where nothing matches.'},
  ],
};

/// A fake API with Learn's routes stubbed.
FakeApi learnFakeApi({Map<String, Object?>? today, List<Map<String, Object?>>? review, bool speech = true}) {
  final fake = FakeApi()
    ..on('GET', '/api/v1/playgrounds/today', FakeReply.ok(today ?? learnTodayJson()))
    ..on('GET', '/api/v1/review/queue', FakeReply.ok(reviewQueueJson(review ?? [pluginCardJson()])))
    ..on('GET', '/api/v1/playgrounds/sql/content', FakeReply.ok(sqlContentJson()))
    ..on('GET', '/api/v1/playgrounds/sql/progress', const FakeReply.ok([]))
    ..on('GET', '/api/v1/interview-preps/speech', FakeReply.ok({'available': speech}));
  for (final step in ['count', 'read-me', 'guess']) {
    fake.on('POST', '/api/v1/playgrounds/sql/steps/joins/$step/events', const FakeReply.ok({}));
  }
  return fake;
}

/// The event types sent so far, in order, as `'joins/count START'`.
List<String> sentEvents(FakeApi api) => [
  for (final r in api.requests)
    if (r.method == 'POST' && r.path.endsWith('/events')) '${r.path.split('/steps/')[1].replaceAll('/events', '')} ${(r.body as Map)['type']}',
];
