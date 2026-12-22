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
}
