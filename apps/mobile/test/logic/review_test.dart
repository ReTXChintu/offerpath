import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/play/tutor_policy.dart';
import 'package:offerpath_mobile/logic/review.dart';
import 'package:offerpath_mobile/models/playgrounds.dart';
import 'package:offerpath_mobile/models/review_queue.dart';

import '../support/learn_fixtures.dart';
import '../support/review_fixtures.dart';

ReviewQueueCard card(Map<String, Object?> j) => ReviewQueueCard.fromJson(j);

void main() {
  group('sources', () {
    test('every source the queue has, by its name or its plugin column; a new one is "other"', () {
      for (final s in ReviewSource.values.where((s) => s != ReviewSource.other)) {
        expect(reviewSourceOf(s.name, ''), s);
      }
      expect(reviewSourceOf(null, '@mock'), ReviewSource.mock);
      expect(reviewSourceOf(null, 'sql'), ReviewSource.plugin);
      expect(reviewSourceOf('whiteboard', '@whiteboard'), ReviewSource.other);
    });

    test("an unknown source's card still shows, with the server's label or a plain one", () {
      final c = reviewCardJson(source: 'whiteboard', sourceLabel: 'From the whiteboard');
      expect(showReview(card(c))!.sourceLabel, 'From the whiteboard');
      expect(showReview(card(reviewCardJson(source: 'whiteboard', sourceLabel: null)))!.sourceLabel, 'From Offerpath');
      expect(showReview(card({...c, 'card': null})), isNull, reason: 'nothing to show');
    });

    test('odd rows never throw', () {
      final q = ReviewQueue.fromJson({
        'cards': [
          {'id': 'x', 'card': 'text', 'dueAt': 7, 'options': 3},
          'nonsense',
          {'source': 'prep'},
        ],
      });
      expect(q.cards.single.isDue(DateTime.now()), isTrue);
      expect(showReview(q.cards.single), isNull);
    });

    test('a lesson step is named from its content, else from the day, else from its id', () {
      final view = card(pluginCardJson());
      final content = PluginContent.fromJson(sqlContentJson());
      final shown = showReview(view, content: content)!;
      expect(shown.title, 'Count with LEFT JOIN');
      expect(shown.sourceLabel, 'From a lesson: you used a hint · SQL (PostgreSQL)');
      expect(shown.step!.key, 'joins/count');
      expect(showReview(view, today: LearnToday.fromJson(learnTodayJson()))!.title, 'Count with LEFT JOIN');
      expect(showReview(card(pluginCardJson(step: 'joins/left-join')))!.title, 'Left join');
    });
  });

  group('when a grade brings a card back, as the server schedules it', () {
    int days(int repetitions, int interval, ReviewGrade g) => reviewIntervalDays(card(reviewCardJson(repetitions: repetitions, intervalDays: interval)), g);

    test('SM-2: missed is tomorrow; the second review is 6 days; then by the ease', () {
      expect(days(3, 40, ReviewGrade.missed), 1);
      expect(days(0, 0, ReviewGrade.gotIt), 1);
      expect(days(1, 1, ReviewGrade.almost), 6);
      expect(days(1, 1, ReviewGrade.gotIt), 6);
      expect(days(2, 6, ReviewGrade.gotIt), 16); // 6 × 2.6
      expect(days(2, 6, ReviewGrade.almost), 14); // 6 × 2.36
      expect(days(3, 170, ReviewGrade.gotIt), 180);
    });

    test('words for it', () {
      expect(inDays(1), 'tomorrow');
      expect(inDays(6), 'in 6 days');
      final now = DateTime(2026, 12, 28, 9);
      expect(reviewDueLabel(now, now), 'due now');
      expect(reviewDueLabel(now.add(const Duration(hours: 5)), now), 'tomorrow');
      expect(reviewDueLabel(now.add(const Duration(days: 2, hours: 1)), now), 'in 3 days');
    });
  });

  group('where a card came from', () {
    ReviewPlace? place(Map<String, Object?> link) => reviewPlace(ReviewLink.fromJson(link.cast()));

    test('every link the API sends has a page on the phone', () {
      expect(place({'kind': 'step', 'pluginId': 'sql', 'lessonId': 'joins', 'stepId': 'count'})!.step!.key, 'joins/count');
      final q = place({'kind': 'prep-question', 'prepId': 'p1', 'questionId': 'q1'})!;
      expect((q.kind, q.id, q.questionId), (ReviewPlaceKind.prepQuestion, 'p1', 'q1'));
      expect(place({'kind': 'mock', 'interviewId': 'm1'})!.kind, ReviewPlaceKind.mock);
      final call = place({'kind': 'path', 'path': '/practice-call/c9', 'label': 'Open the call review'})!;
      expect((call.kind, call.id, call.label), (ReviewPlaceKind.call, 'c9', 'Open the call review'));
      expect(place({'kind': 'path', 'path': '/practice-room/r9'})!.kind, ReviewPlaceKind.room);
      final again = place({'kind': 'path', 'path': '/interviews/practice?prepId=gravity', 'label': 'Practise again'})!;
      expect((again.kind, again.id), (ReviewPlaceKind.prep, 'gravity'));
    });

    test('a page the phone does not have, and a link kind it does not know, give no button', () {
      expect(place({'kind': 'path', 'path': '/learn/path'}), isNull);
      expect(place({'kind': 'hologram', 'id': 'x'}), isNull);
      expect(place({'kind': 'mock'}), isNull);
      expect(reviewPlace(null), isNull);
    });
  });

  group('the tutor policy on a card (as enforceNoCodeInProse)', () {
    test('names stay; statements, blocks and one-line code go', () {
      expect(proseOnly('Use `ROW_NUMBER()` and a `LEFT JOIN`.'), 'Use `ROW_NUMBER()` and a `LEFT JOIN`.');
      expect(proseOnly('Filter with `WHERE rn = 1` outside.'), 'Filter with $inlineCodeNotice outside.');
      expect(proseOnly('Like this:\n```sql\nSELECT 1\n```'), isNot(contains('SELECT')));
      expect(proseOnly('SELECT id FROM users WHERE rn'), codeRedactedNotice);
      expect(proseOnly('Then const total = sum'), codeRedactedNotice);
      expect(proseOnly('query Orders { id }'), codeRedactedNotice);
    });

    test('a question keeps the code it asks about, whatever its source; the title shows none', () {
      for (final source in ['prep', 'mock', 'practice', 'explain', 'recall']) {
        final shown = showReview(card(reviewCardJson(source: source, title: 'Try `SELECT a FROM b`', prompt: 'Fix:\n```js\nconst x = 1\n```')))!;
        expect(shown.title, isNot(contains('SELECT')));
        expect(shown.prompt, contains('const x = 1'));
      }
    });
  });
}
