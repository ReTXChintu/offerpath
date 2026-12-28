import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/interviews_screen.dart';
import 'package:offerpath_mobile/models/calendar.dart';
import 'package:offerpath_mobile/models/practice_review.dart';

import 'support/fake_api.dart';

void main() {
  group('past practice', () {
    test('one list, newest first; calls and rooms only once ended', () {
      final list = mergePastPractice(
        mocks: [PastPractice(kind: PastKind.mock, id: 'm1', title: 'Gravity', at: DateTime(2026, 12, 20), score10: 6)],
        calls: [
          PracticeSummary.fromJson({'id': 'c1', 'title': 'Call with Ravi', 'status': 'ENDED', 'startedAt': '2026-12-22T10:00:00Z', 'questions': 5, 'answered': 4, 'averageScore': 7.5}, PracticeKind.call),
          PracticeSummary.fromJson({'id': 'c2', 'title': 'Running call', 'status': 'ACTIVE', 'startedAt': '2026-12-23T10:00:00Z'}, PracticeKind.call),
        ],
        rooms: [
          PracticeSummary.fromJson({'id': 'r1', 'title': 'Room', 'status': 'ENDED', 'createdAt': '2026-12-21T10:00:00Z', 'exchanges': 3, 'guestName': 'Asha', 'averageScore': null}, PracticeKind.room),
        ],
      );
      expect(list.map((p) => p.id), ['c1', 'r1', 'm1']);
      expect(list.first.score10, 7.5);
      expect(list[1].detail, 'with Asha · 3 answers');
    });

    testWidgets('a call still running shows no questions or answers', (tester) async {
      final fake = FakeApi()
        ..on('GET', '/api/v1/practice-calls/c2', const FakeReply.ok({
              'id': 'c2',
              'title': 'Running call',
              'status': 'ACTIVE',
              'endedAt': null,
              'exchanges': [
                {'id': 'e1', 'question': 'What is a closure?', 'answer': '', 'improvedAnswer': 'A function with its scope.'},
              ],
            }));
      await tester.pumpWidget(MaterialApp(home: PracticeReviewPage(api: fake.client(), kind: PracticeKind.call, id: 'c2')));
      await tester.pumpAndSettle();
      expect(find.text('Still running'), findsOneWidget);
      expect(find.textContaining('closure'), findsNothing);
      expect(find.textContaining('A function with its scope'), findsNothing);
    });

    testWidgets('an ended call shows the answer first, then the grade and the fixes', (tester) async {
      final fake = FakeApi()
        ..on('GET', '/api/v1/practice-calls/c1', const FakeReply.ok({
              'id': 'c1',
              'title': 'Call with Ravi',
              'status': 'ENDED',
              'endedAt': '2026-12-22T10:30:00Z',
              'exchanges': [
                {
                  'id': 'e1',
                  'question': 'What is a closure?',
                  'answer': 'It keeps the variables.',
                  'score': 6,
                  'corrections': [
                    {'quote': 'keeps the variables', 'problem': 'Vague', 'better': 'keeps a reference to its outer scope'},
                  ],
                  'feedback': {'covered': [], 'missed': ['Stale closures in loops'], 'mistakes': [], 'feedback': null},
                  'improvedAnswer': 'A closure is a function plus the scope it was made in.',
                },
              ],
            }));
      await tester.pumpWidget(MaterialApp(home: PracticeReviewPage(api: fake.client(), kind: PracticeKind.call, id: 'c1', title: 'Call with Ravi')));
      await tester.pumpAndSettle();
      expect(find.text('It keeps the variables.'), findsOneWidget);
      expect(find.text('6/10 Almost'), findsOneWidget);
      expect(find.text('✗ Not said: Stale closures in loops'), findsOneWidget);
      expect(find.text('A closure is a function plus the scope it was made in.'), findsOneWidget);
    });
  });

  test('the calendar agenda groups by day, soonest first', () {
    final agenda = CalendarAgenda.fromJson({
      'items': [
        {'id': 'event:2', 'source': 'EVENT', 'title': 'Revise GraphQL', 'startsAt': '2026-12-29T13:30:00Z', 'eventId': '2', 'kind': 'REMINDER'},
        {'id': 'interview:a:i', 'source': 'INTERVIEW', 'title': 'Gravity interview', 'startsAt': '2026-12-28T10:30:00Z', 'applicationId': 'a'},
      ],
      'google': {'linked': false, 'error': null},
    });
    expect(agenda.items.first.title, 'Gravity interview');
    expect(agenda.items.first.isInterview, isTrue);
    expect(agenda.items.last.isOwn, isTrue);
    expect(agendaByDay(agenda.items).length, 2);
  });
}
