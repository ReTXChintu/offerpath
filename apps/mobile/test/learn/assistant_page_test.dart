import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/assistant_page.dart';
import 'package:offerpath_mobile/learn/prep_lesson_page.dart';
import 'package:offerpath_mobile/learn/voice.dart';
import 'package:offerpath_mobile/models/interview_prep.dart';

import '../support/fake_api.dart';

void main() {
  testWidgets('asks the assistant, with the page, and shows the answer and what it did', (tester) async {
    final fake = FakeApi()
      ..on('GET', '/api/v1/assistant/messages', FakeReply.ok({'messages': []}))
      ..on(
          'POST',
          '/api/v1/assistant/messages',
          FakeReply.ok({
            'messages': [
              {'id': 'u', 'role': 'user', 'content': 'Add GraphQL to today', 'actions': []},
              {
                'id': 'a',
                'role': 'assistant',
                'content': 'Added GraphQL to today.',
                'actions': [
                  {'type': 'ADD_TO_TODAY', 'ok': true, 'summary': 'Added "GraphQL" to today\'s learning (20 min).', 'link': {'page': 'today'}, 'navigate': false},
                ],
              },
            ],
          }));
    await tester.pumpWidget(MaterialApp(
      home: AssistantPage(api: fake.client(), initial: 'Add GraphQL to today', page: 'Interview prep lesson', screen: 'Lesson: GraphQL', voice: FakeVoiceInput(available: false)),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Added GraphQL to today.'), findsOneWidget);
    expect(find.text('Added "GraphQL" to today\'s learning (20 min).'), findsOneWidget);
    expect(fake.requests.last.body, {'message': 'Add GraphQL to today', 'page': 'Interview prep lesson', 'screen': 'Lesson: GraphQL', 'confirm': true});
  });

  testWidgets('a proposed change waits for Confirm; Confirm runs that one, Cancel runs nothing', (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    Map<String, Object?> action(String status, String summary, {bool ok = false}) => {'type': 'ADD_TO_TODAY', 'ok': ok, 'status': status, 'summary': summary, 'link': null, 'navigate': false};
    Map<String, Object?> event(String status, String summary, {bool ok = false}) => {'type': 'ADD_EVENT', 'ok': ok, 'status': status, 'summary': summary, 'link': null, 'navigate': false};
    final fake = FakeApi()
      ..on('GET', '/api/v1/assistant/messages', FakeReply.ok({'messages': []}))
      ..on('POST', '/api/v1/assistant/messages', FakeReply.ok({
            'messages': [
              {'id': 'u', 'role': 'user', 'content': 'Add GraphQL and remind me at 7', 'actions': []},
              {
                'id': 'a',
                'role': 'assistant',
                'content': 'I can do both.',
                'actions': [action('proposed', 'Add "GraphQL" to today\'s learning (20 min).'), event('proposed', 'Add "Revise GraphQL" at 19:00 today.')],
              },
            ],
          }))
      ..on('POST', '/api/v1/assistant/messages/a/actions/0', FakeReply.ok({
            'message': {
              'id': 'a',
              'role': 'assistant',
              'content': 'I can do both.',
              'actions': [action('done', 'Added "GraphQL" to today\'s learning (20 min).', ok: true), event('proposed', 'Add "Revise GraphQL" at 19:00 today.')],
            },
          }))
      ..on('POST', '/api/v1/assistant/messages/a/actions/1', FakeReply.ok({
            'message': {
              'id': 'a',
              'role': 'assistant',
              'content': 'I can do both.',
              'actions': [action('done', 'Added "GraphQL" to today\'s learning (20 min).', ok: true), event('cancelled', 'Cancelled: Add "Revise GraphQL" at 19:00 today.')],
            },
          }));
    await tester.pumpWidget(MaterialApp(home: AssistantPage(api: fake.client(), initial: 'Add GraphQL and remind me at 7', voice: FakeVoiceInput(available: false))));
    await tester.pumpAndSettle();

    // Two proposals, nothing run yet.
    expect(find.text('Confirm this change'), findsNWidgets(2));
    expect(fake.requests.where((r) => r.path.contains('/actions/')), isEmpty);

    await tester.tap(find.widgetWithText(FilledButton, 'Confirm').first);
    await tester.pumpAndSettle();
    final confirm = fake.requests.lastWhere((r) => r.path.contains('/actions/'));
    expect(confirm.path, '/api/v1/assistant/messages/a/actions/0');
    expect(confirm.body, {'decision': 'confirm'});
    expect(find.text('Added "GraphQL" to today\'s learning (20 min).'), findsOneWidget);
    expect(find.text('Confirm this change'), findsOneWidget);

    await tester.tap(find.widgetWithText(OutlinedButton, 'Cancel'));
    await tester.pumpAndSettle();
    final cancel = fake.requests.lastWhere((r) => r.path.contains('/actions/'));
    expect(cancel.path, '/api/v1/assistant/messages/a/actions/1');
    expect(cancel.body, {'decision': 'cancel'});
    expect(find.text('Confirm this change'), findsNothing);
    expect(find.text('Cancelled: Add "Revise GraphQL" at 19:00 today.'), findsOneWidget);
  });

  testWidgets('keeps the message when no AI can answer', (tester) async {
    final fake = FakeApi()
      ..on('GET', '/api/v1/assistant/messages', FakeReply.ok({'messages': []}))
      ..on('POST', '/api/v1/assistant/messages', FakeReply.problem(503, 'ai-unavailable', 'AI unavailable', detail: 'Your laptop is offline and no OpenAI fallback key is saved.'));
    await tester.pumpWidget(MaterialApp(home: AssistantPage(api: fake.client(), voice: FakeVoiceInput(available: false))));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'What is jitter?');
    await tester.tap(find.byTooltip('Send'));
    await tester.pumpAndSettle();
    expect(find.text('What is jitter?'), findsOneWidget);
    expect(find.textContaining('laptop is offline'), findsOneWidget);
  });

  testWidgets('read in depth opens the technology in Learn', (tester) async {
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final fake = FakeApi()
      ..on('POST', '/api/v1/interview-preps/p1/lessons/l1/read-in-depth', FakeReply.ok({'technologyId': 't-node', 'name': 'Node.js'}))
      ..on('GET', '/api/v1/concepts', FakeReply.ok([
            {'id': 'c1', 'name': 'The event loop', 'description': 'How Node runs async work.'},
          ]));
    final lesson = PrepLesson.fromJson({
      'id': 'l1',
      'order': 0,
      'topic': 'Node.js and Express.js',
      'why': 'The stack.',
      'covers': 'event loop',
      'familiarity': 'REFRESH',
      'status': 'READY',
      'technologies': [
        {'id': 't-node', 'name': 'Node.js'},
      ],
    });
    await tester.pumpWidget(MaterialApp(home: PrepLessonPage(api: fake.client(), prepId: 'p1', lesson: lesson)));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(OutlinedButton, 'Node.js'));
    await tester.pumpAndSettle();
    expect(fake.requests.first.body, {'technologyId': 't-node'});
    expect(find.text('The event loop'), findsOneWidget);
  });
}
