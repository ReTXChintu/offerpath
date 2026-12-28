import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/models/playgrounds.dart';
import 'package:offerpath_mobile/models/review_queue.dart';
import 'package:offerpath_mobile/services/api_client.dart';
import 'package:offerpath_mobile/services/learn_api.dart';
import 'package:offerpath_mobile/state/learn_home_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/fake_api.dart';
import '../support/learn_fixtures.dart';
import '../support/review_fixtures.dart';

const _grade = '/api/v1/review/cards/c1/grade';

List<FakeRequest> grades(FakeApi api) => api.requests.where((r) => r.path.endsWith('/grade')).toList();

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<(FakeApi, LearnHomeController)> loaded(List<Map<String, Object?>> cards) async {
    final fake = learnFakeApi(review: cards);
    final c = LearnHomeController(LearnApi(fake.client()));
    await c.refresh();
    await c.keeping;
    return (fake, c);
  }

  test('every source is due in one list, in the order of the queue; later cards wait', () async {
    final (_, c) = await loaded([
      for (final s in ['prep', 'mock', 'explain', 'practice', 'whiteboard']) reviewCardJson(id: s, source: s, title: s),
      recallCardJson(),
      pluginCardJson(),
      reviewCardJson(id: 'later', dueAt: reviewFuture),
      {...reviewCardJson(id: 'new-kind', source: 'hologram'), 'card': null},
    ]);
    expect(c.dueReviews().map((r) => r.view.id), ['prep', 'mock', 'explain', 'practice', 'whiteboard', 'r1', 's1']);
    expect(c.laterReviews().map((r) => r.view.id), ['later']);
    expect(c.unreadableReviews(), 1);
  });

  test('a grade is sent as the desktop sends it, and the card leaves the list at once', () async {
    final (fake, c) = await loaded([reviewCardJson()]);
    fake.on('POST', _grade, const FakeReply.ok({'card': null, 'graduated': true, 'nextDueAt': null}));
    final r = await c.gradeReview(c.dueReviews().single.view, grade: ReviewGrade.gotIt);
    expect(r.waiting, isFalse);
    expect(grades(fake).single.body, {'grade': 'got-it'});
    expect(c.dueReviews(), isEmpty);
    expect(c.reviewsWaiting, 0);
  });

  test('offline: the queue comes from the copy on the phone, and a grade waits, also after a restart', () async {
    final (fake, c) = await loaded([reviewCardJson(), reviewCardJson(id: 'c2')]);
    fake.offline = true;
    await c.refresh();
    expect(c.reviewSavedAt, isNotNull);
    expect(c.dueReviews(), hasLength(2));

    final r = await c.gradeReview(c.dueReviews().first.view, grade: ReviewGrade.almost);
    expect(r.waiting, isTrue);
    expect(c.dueReviews().map((r) => r.view.id), ['c2']);
    expect(c.reviewsWaiting, 1);

    final again = LearnHomeController(LearnApi(fake.client()));
    await again.refresh();
    expect(again.dueReviews().map((r) => r.view.id), ['c2']);
    expect(again.reviewsWaiting, 1);

    // Back online: it is sent once, and the queue is read again.
    fake
      ..offline = false
      ..on('POST', _grade, const FakeReply.ok({}));
    await again.refresh();
    await again.refresh();
    expect(grades(fake).single.body, {'grade': 'almost'});
    expect(again.reviewsWaiting, 0);
  });

  test('a waiting grade is not sent twice when its card was rescheduled meanwhile', () async {
    final (fake, c) = await loaded([reviewCardJson()]);
    fake.offline = true;
    await c.gradeReview(c.dueReviews().single.view, grade: ReviewGrade.gotIt);
    // The reply was lost, but the server had taken the grade (or another device graded it).
    fake
      ..offline = false
      ..on('GET', '/api/v1/review/queue', FakeReply.ok(reviewQueueJson([reviewCardJson(dueAt: reviewFuture)])));
    await c.refresh();
    expect(grades(fake), isEmpty);
    expect(c.reviewsWaiting, 0);
    expect(c.laterReviews(), hasLength(1));
  });

  test('a waiting grade stays while the server has a problem, and the card shows again when it is refused', () async {
    final (fake, c) = await loaded([reviewCardJson()]);
    fake.offline = true;
    await c.gradeReview(c.dueReviews().single.view, grade: ReviewGrade.gotIt);
    fake
      ..offline = false
      ..on('POST', _grade, FakeReply.problem(500, 'error', 'Broken'));
    await c.refresh();
    expect(c.reviewsWaiting, 1);
    expect(c.dueReviews(), isEmpty);

    fake.on('POST', _grade, FakeReply.problem(400, 'validation-failed', 'No'));
    await c.refresh();
    expect(c.reviewsWaiting, 0);
    expect(c.dueReviews(), hasLength(1), reason: 'never lost silently');
  });

  test('a server error is thrown, and the card stays due', () async {
    final (fake, c) = await loaded([reviewCardJson()]);
    fake.on('POST', _grade, FakeReply.problem(500, 'error', 'Broken'));
    await expectLater(c.gradeReview(c.dueReviews().single.view, grade: ReviewGrade.gotIt), throwsA(isA<ApiException>()));
    expect(c.dueReviews(), hasLength(1));
    expect(c.reviewsWaiting, 0);
  });

  test("a recall card's choice is right or wrong on the phone too when offline", () async {
    final (fake, c) = await loaded([recallCardJson()]);
    fake.offline = true;
    final r = await c.gradeReview(c.dueReviews().single.view, choice: 0);
    expect((r.waiting, r.correct, r.correctIndex), (true, false, 1));
    fake
      ..offline = false
      ..on('POST', '/api/v1/review/cards/r1/grade', const FakeReply.ok({'correct': false, 'correctIndex': 1}));
    await c.refresh();
    expect(grades(fake).single.body, {'choice': 0});
  });

  test("a passed reading step waits offline like a grade; a refused pass keeps the card due", () async {
    final (fake, c) = await loaded([pluginCardJson(step: 'joins/read-me')]);
    const pass = StepEvent(pluginId: 'sql', stepKey: 'joins/read-me', type: 'PASS', contentHash: 'h-read', pluginVersion: '1.0.0');
    fake.on('POST', '/api/v1/playgrounds/sql/steps/joins/read-me/events', FakeReply.problem(400, 'validation-failed', 'No'));
    expect(await c.passReview(c.dueReviews().single.view, pass), EventOutcome.refused);
    expect(c.dueReviews(), hasLength(1));

    fake.offline = true;
    expect(await c.passReview(c.dueReviews().single.view, pass), EventOutcome.waiting);
    expect(c.dueReviews(), isEmpty);
    expect(c.reviewsWaiting, 1);
  });

  test('removing: gone already is fine, a failure is thrown', () async {
    final (fake, c) = await loaded([reviewCardJson(), reviewCardJson(id: 'c2')]);
    await c.removeReview(c.dueReviews().first.view); // 404
    expect(c.dueReviews().map((r) => r.view.id), ['c2']);
    fake.offline = true;
    await expectLater(c.removeReview(c.dueReviews().single.view), throwsA(isA<ApiException>()));
    expect(c.dueReviews(), hasLength(1));
  });

  test('the queue failing leaves the rest of Learn working, and the other way round', () async {
    final (fake, c) = await loaded([reviewCardJson()]);
    fake.on('GET', '/api/v1/review/queue', FakeReply.problem(500, 'error', 'Broken'));
    await c.refresh();
    expect(c.error, isNull);
    expect(c.reviewError, isNotNull);
    expect(c.dueReviews(), hasLength(1), reason: 'what was loaded stays');

    fake
      ..on('GET', '/api/v1/review/queue', FakeReply.ok(reviewQueueJson([])))
      ..on('GET', '/api/v1/playgrounds/today', FakeReply.problem(500, 'error', 'Broken'));
    await c.refresh();
    expect(c.error, isNotNull);
    expect(c.reviewError, isNull);
    expect(c.dueReviews(), isEmpty);
  });
}
