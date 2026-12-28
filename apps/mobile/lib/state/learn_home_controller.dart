import 'dart:async';

import 'package:flutter/foundation.dart';

import '../learn/ui.dart';
import '../logic/review.dart';
import '../models/playgrounds.dart';
import '../models/review_queue.dart';
import '../services/api_client.dart';
import '../services/learn_api.dart';

/// The phone's new Learn (playground plugins): today's goal, streak and
/// routine, the one Review queue, the installed plugins and their content.
/// Everything read is kept on the phone, so Learn works offline; [savedAt]
/// says when the copy shown was saved.
class LearnHomeController extends ChangeNotifier {
  LearnHomeController(this.api);

  final LearnApi api;

  LearnToday? today;
  DateTime? savedAt;
  bool loading = false;
  Object? error;

  /// Every review card, from every source (`GET /review/queue`): the one list
  /// behind Study's count, the Review page and Start my day's Review block.
  ReviewQueue? review;

  /// When the queue shown is the copy kept on this phone, the time it was saved.
  DateTime? reviewSavedAt;
  Object? reviewError;

  /// Reviewed here, by review key: hidden until the queue says so too.
  final Set<String> _reviewed = {};

  /// Reviewed with no connection, still to be sent: graded cards by review
  /// key, and passed steps.
  Set<String> _waitingGrades = {};
  Set<String> _waitingSteps = {};

  bool _isWaiting(ReviewQueueCard c) => _waitingGrades.contains(c.reviewKey) || (c.source == ReviewSource.plugin && _waitingSteps.contains('${c.pluginId}/${c.stepId}'));

  /// How many cards were reviewed on this phone and wait for a connection.
  int get reviewsWaiting => (review?.cards ?? const <ReviewQueueCard>[]).where(_isWaiting).length;

  final Map<String, PluginContent> _contents = {};
  final Map<String, Future<PluginContent>> _loading = {};

  bool get offline => savedAt != null;

  /// The background fetch of every installed plugin's content, for offline.
  Future<void>? keeping;

  Future<void> refresh() async {
    if (loading) return;
    loading = true;
    notifyListeners();
    try {
      final kept = await api.today();
      today = kept.value;
      savedAt = kept.savedAt;
      error = null;
      if (!kept.offline) {
        // Not awaited: keeping copies for offline must not hold up the page.
        unawaited(keeping = _keepForOffline(kept.value));
      }
    } catch (e) {
      error = e;
    }
    // After Learn's day: that call sends the passes waiting on the phone
    // first, so the queue has them. No connection then means none now.
    try {
      final noConnection = offline && error == null || (error is ApiException && (error as ApiException).isNetwork);
      final kept = await api.reviewQueue(keptOnly: noConnection);
      review = kept.value;
      reviewSavedAt = kept.savedAt;
      reviewError = null;
    } catch (e) {
      reviewError = e;
    }
    await _readWaiting();
    loading = false;
    notifyListeners();
  }

  Future<void> _readWaiting() async {
    final waiting = await api.waitingReviews();
    _waitingGrades = waiting.grades;
    _waitingSteps = waiting.steps;
  }

  bool _isReviewed(ReviewQueueCard c) => _reviewed.contains(c.reviewKey) || _isWaiting(c);

  ShownReview? _show(ReviewQueueCard c) => showReview(c, today: today, content: _contents[c.pluginId]);

  /// The cards due now, in the queue's order (an upcoming interview's first).
  /// Every count on the phone is this list's length.
  List<ShownReview> dueReviews([DateTime? now]) => [
    for (final c in review?.cards ?? const <ReviewQueueCard>[])
      if (c.isDue(now ?? DateTime.now()) && !_isReviewed(c)) ?_show(c),
  ];

  /// The cards that come back later, soonest first.
  List<ShownReview> laterReviews([DateTime? now]) => [
    for (final c in review?.cards ?? const <ReviewQueueCard>[])
      if (!c.isDue(now ?? DateTime.now())) ?_show(c),
  ];

  /// Due cards this app version can't show (a newer kind of card).
  int unreadableReviews([DateTime? now]) => (review?.cards ?? const <ReviewQueueCard>[]).where((c) => c.isDue(now ?? DateTime.now()) && _show(c) == null).length;

  /// Grades a card (or answers a recall card's question). Throws when the
  /// server refuses; with no connection the grade waits on the phone.
  Future<ReviewGradeResult> gradeReview(ReviewQueueCard card, {ReviewGrade? grade, int? choice}) async {
    final result = await api.gradeReview(card, grade: grade, choice: choice);
    if (result.waiting) {
      _waitingGrades.add(card.reviewKey);
      notifyListeners();
    } else {
      markReviewed(card);
    }
    return result;
  }

  /// Sends the pass of a due lesson step (one the phone can really pass:
  /// reading or a prediction, never code). Whether it was sent, waits for a
  /// connection, or was refused (the card then stays due).
  Future<EventOutcome> passReview(ReviewQueueCard card, StepEvent pass) async {
    final outcome = await api.send(pass);
    if (outcome == EventOutcome.waiting) {
      _waitingSteps.add('${card.pluginId}/${card.stepId}');
      notifyListeners();
    } else if (outcome == EventOutcome.sent) {
      markReviewed(card);
    }
    return outcome;
  }

  /// The card was reviewed another way (its question answered well again).
  void markReviewed(ReviewQueueCard card) {
    _reviewed.add(card.reviewKey);
    notifyListeners();
  }

  /// Takes a card out of the queue. Throws when it couldn't.
  Future<void> removeReview(ReviewQueueCard card) async {
    await api.removeReview(card);
    markReviewed(card);
  }

  Future<void> _keepForOffline(LearnToday t) async {
    final ids = t.plugins.where((p) => p.phone != 'none').map((p) => p.pluginId).toList();
    await api.keepForOffline(ids);
    for (final id in ids) {
      final c = await api.keptContent(id);
      if (c != null) _contents[id] = c;
    }
  }

  /// A plugin's content: from memory, else the server (kept for offline),
  /// else the copy on the phone.
  Future<PluginContent> content(String pluginId) {
    final have = _contents[pluginId];
    final version = today?.plugin(pluginId)?.version;
    if (have != null && (version == null || version.isEmpty || have.version == version)) return Future.value(have);
    return _loading[pluginId] ??= () async {
      try {
        final kept = await api.content(pluginId);
        _contents[pluginId] = kept.value;
        return kept.value;
      } finally {
        _loading.remove(pluginId);
      }
    }();
  }

  /// Sends a step event (queued while offline) and refreshes the numbers.
  Future<EventOutcome> record(StepEvent event, {bool refreshAfter = true}) async {
    final outcome = await api.send(event);
    if (refreshAfter) await refresh();
    return outcome;
  }

  String? get errorMessage => error == null ? null : learnErrorMessage(error);
}
