import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/prep_lesson_page.dart';
import 'package:offerpath_mobile/models/interview_prep.dart';

import '../support/fake_api.dart';
import '../support/prep_fixtures.dart';

Map<String, Object?> lessonJson({String status = 'PENDING', bool content = false, String? learnedAt}) => {
      'id': 'l1',
      'order': 0,
      'topic': 'GraphQL',
      'why': 'The job lists REST and GraphQL.',
      'covers': 'schemas, resolvers, N+1',
      'familiarity': 'NEW',
      'status': status,
      'error': null,
      'learnedAt': learnedAt,
      'content': content
          ? {
              'summary': 'A query language for APIs.',
              'whyItMatters': 'Clients fetch exactly what they need.',
              'keyIdeas': [
                {'title': 'Resolvers', 'explanation': 'Functions that fetch each field.'},
              ],
              'example': {'title': 'Orders', 'explanation': 'Batch with DataLoader.', 'code': 'const loader = new DataLoader(load);', 'language': 'ts'},
              'inTheInterview': 'They ask about N+1.',
              'yourAngle': 'You built REST APIs.',
              'pitfalls': ['Unbounded query depth'],
              'checkYourself': [
                {'question': 'What is N+1?', 'answer': 'One query per item.'},
              ],
              'learnMore': ['GraphQL docs'],
            }
          : null,
    };

Map<String, Object?> prepWith(Map<String, Object?> lesson) => {...prepJson(), 'lessons': [lesson]};

void main() {
  testWidgets('opening an unwritten lesson writes it, waits, then it can be learned', (tester) async {
    tester.view.physicalSize = const Size(1080, 3000);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final fake = FakeApi()
      ..on('POST', '/api/v1/interview-preps/p1/lessons/l1/write', FakeReply.ok(prepWith(lessonJson(status: 'WRITING'))))
      ..on('GET', '/api/v1/interview-preps/p1', FakeReply.ok(prepWith(lessonJson(status: 'READY', content: true))));
    Prep? told;
    await tester.pumpWidget(MaterialApp(
      home: PrepLessonPage(
        api: fake.client(),
        prepId: 'p1',
        lesson: PrepLesson.fromJson(lessonJson()),
        onChanged: (p) => told = p,
        pollEvery: const Duration(milliseconds: 10),
      ),
    ));
    await tester.pump();
    expect(find.textContaining('Writing this lesson'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 20));
    await tester.pumpAndSettle();
    expect(find.text('A query language for APIs.'), findsOneWidget);
    expect(find.text('const loader = new DataLoader(load);'), findsOneWidget);
    expect(told?.lessons.single.status, 'READY');

    await tester.tap(find.text('Show the answer'));
    await tester.pumpAndSettle();
    expect(find.text('One query per item.'), findsOneWidget);

    fake.on('PATCH', '/api/v1/interview-preps/p1/lessons/l1',
        FakeReply.ok(prepWith(lessonJson(status: 'READY', content: true, learnedAt: '2026-12-23T10:00:00.000Z'))));
    await tester.tap(find.text('Mark as learned'));
    await tester.pumpAndSettle();
    expect(fake.requests.last.body, {'learned': true});
    expect(find.text('Learned'), findsWidgets);
  });

  test('questions come in sections: HR, one per lesson, then the mixed round', () {
    final prep = Prep.fromJson({
      ...prepJson(questions: [
        prepQuestionJson(id: 'q1', kind: 'TECHNICAL', question: 'Mixed.'),
        prepQuestionJson(id: 'q2', order: 1, kind: 'HR', question: 'Tell me about yourself.'),
        {...prepQuestionJson(id: 'q3', order: 2, question: 'What is a resolver?'), 'lessonId': 'l1'},
      ]),
      'lessons': [
        lessonJson(status: 'READY', content: true),
        {...lessonJson(), 'id': 'l2', 'order': 1, 'topic': 'AWS'},
      ],
    });
    final sections = prep.questionSections;
    expect(sections.map((s) => s.$1), ['Introduction and HR', '1. GraphQL', '2. AWS', 'Mixed round']);
    expect(sections[1].$3.single.question, 'What is a resolver?');
    expect(sections[2].$3, isEmpty);
  });
}
