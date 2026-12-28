import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/logic/day_plan.dart';
import 'package:offerpath_mobile/logic/morning.dart';
import 'package:offerpath_mobile/logic/study.dart';
import 'package:offerpath_mobile/models/application.dart';
import 'package:offerpath_mobile/models/interview_prep.dart';
import 'package:offerpath_mobile/models/playgrounds.dart';

import '../support/learn_fixtures.dart';
import '../support/prep_fixtures.dart';

ApplicationListItem app(String id, String status, {List<Map<String, Object?>> questions = const []}) => ApplicationListItem.fromJson({
      'application': {'id': id, 'jobId': 'j-$id', 'status': status, 'pendingQuestions': questions, 'updatedAt': '2026-12-24T08:00:00Z'},
      'job': {'id': 'j-$id', 'title': 'Engineer $id', 'company': 'Co $id'},
    });

LearnToday learn({int cards = 6}) => LearnToday.fromJson(learnTodayJson(review: [
      for (var i = 0; i < cards; i++) {'pluginId': 'sql', 'lessonId': 'joins', 'stepId': 's$i', 'title': 'Card $i', 'reason': 'FAILED'},
    ]));

Prep prep({List<double?> scores = const [5, 9, 6]}) => Prep.fromJson(prepJson(company: 'Gravity', questions: [
      for (final (i, s) in scores.indexed) prepQuestionJson(id: 'q$i', order: i, question: 'Question $i', score: s, answer: s == null ? null : 'my answer'),
    ]));

void main() {
  group('buildDayPlan', () {
    test('needs you, then review, then a weak answer, then a short lesson; ten minutes at most', () {
      final plan = buildDayPlan(
        applications: [app('a', 'READY_FOR_REVIEW'), app('b', 'READY_FOR_REVIEW'), app('c', 'APPLIED')],
        learn: learn(),
        preps: [prep()],
      );
      expect(plan.blocks.map((b) => b.kind), [DayBlockKind.needsYou, DayBlockKind.review, DayBlockKind.weakAnswer, DayBlockKind.lesson]);
      expect(plan.minutes, lessThanOrEqualTo(dayPlanMinutes));
      expect(plan.blocks.first.title, 'Approve 2 jobs');
      expect(plan.blocks.first.applicationIds, ['a', 'b']);
      // The weakest answer of the soonest interview: 5/10.
      expect(plan.blocks[2].question!.id, 'q0');
      expect(plan.blocks[2].detail, 'Gravity · 5/10 last time');
      expect(plan.blocks[3].target!.key, 'joins/count');
    });

    test('review takes the time left, a card a minute, and says how many wait', () {
      final plan = buildDayPlan(applications: [app('a', 'READY_FOR_REVIEW')], learn: learn(cards: 12), preps: [prep()]);
      final review = plan.blocks.firstWhere((b) => b.kind == DayBlockKind.review);
      expect(review.reviewCards.length, review.minutes);
      expect(review.title, 'Review ${review.minutes} of 12 cards');
      expect(plan.minutes, dayPlanMinutes);
    });

    test('questions and approvals together; questions alone', () {
      final q = [
        {'id': 'x', 'question': 'Earliest joining date?', 'fieldType': 'text'},
      ];
      expect(buildDayPlan(applications: [app('a', 'READY_FOR_REVIEW'), app('b', 'WAITING_FOR_USER', questions: q)]).blocks.single.title, 'Approve 1 job, answer 1 question');
      expect(buildDayPlan(applications: [app('b', 'WAITING_FOR_USER', questions: q)]).blocks.single.title, 'Answer 1 question');
    });

    test('nothing waiting and nothing to study is an empty plan', () {
      expect(buildDayPlan().isEmpty, isTrue);
      expect(buildDayPlan(applications: [app('c', 'APPLIED')]).isEmpty, isTrue);
    });

    test('good answers are not weak: no weak-answer block', () {
      final plan = buildDayPlan(learn: learn(cards: 0), preps: [prep(scores: [8, 9, null])]);
      expect(plan.blocks.map((b) => b.kind), [DayBlockKind.lesson]);
      // With no cards, the lesson keeps its own length.
      expect(plan.blocks.single.minutes, 5);
    });
  });

  group('readiness', () {
    test('answered share times the average score, as on the desktop', () {
      final p = Prep.fromJson({...prepJson(), 'progress': {'answered': 2, 'total': 4, 'averageScore': 6}});
      expect(prepReadiness(p), 30);
      expect(weakAnswers(prep()).map((q) => q.id), ['q0', 'q2']);
    });
  });

  group('morning notification', () {
    test('once a day, between 07:00 and 11:00, when on', () {
      final at8 = DateTime(2026, 12, 28, 8);
      expect(shouldShowMorning(at8, enabled: true), isTrue);
      expect(shouldShowMorning(at8, enabled: true, lastShownDay: '2026-12-28'), isFalse);
      expect(shouldShowMorning(at8, enabled: true, lastShownDay: '2026-12-27'), isTrue);
      expect(shouldShowMorning(at8, enabled: false), isFalse);
      expect(shouldShowMorning(DateTime(2026, 12, 28, 6, 59), enabled: true), isFalse);
      expect(shouldShowMorning(DateTime(2026, 12, 28, 11), enabled: true), isFalse);
    });
  });

  group('explain it back', () {
    test('picks a review card idea first, else the step before a plugin\'s next', () {
      final content = PluginContent.fromJson(sqlContentJson());
      final today = LearnToday.fromJson(learnTodayJson());
      final pick = pickExplainStep(today, {'sql': content});
      expect(pick, isNotNull);
      expect(pick!.$3.concept, isNotNull);
      expect(pickExplainStep(today, const {}), isNull, reason: 'no content on hand');
    });
  });
}
