import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/json.dart';
import '../models/playgrounds.dart';
import '../models/review_queue.dart';
import 'api_client.dart';

/// A reply, and when it came from the copy kept on this phone (no
/// connection), the time that copy was saved.
class Kept<T> {
  const Kept(this.value, {this.savedAt});
  final T value;

  /// Null when the reply came live.
  final DateTime? savedAt;
  bool get offline => savedAt != null;
}

/// What became of a step event: [sent], [waiting] on the phone for a
/// connection, or [refused] by the server.
enum EventOutcome { sent, waiting, refused }

/// Learn's playground plugins on the phone (docs/learn.md, plan phase 7).
///
/// - Learn's day and each installed plugin's reading content are kept on
///   the phone, as interview preps are, so Learn opens with no connection.
/// - Step events (time, hints, passes) go to the API; without a connection
///   they wait in an outbox on the phone and are sent on the next call.
/// - The Review queue (every source) is kept the same way, and so are the
///   grades given with no connection.
class LearnApi {
  LearnApi(this.api);

  final ApiClient api;

  static const _todayKey = 'offerpath.learn.today';
  static String _contentKey(String id) => 'offerpath.learn.content.$id';
  static const _outboxKey = 'offerpath.learn.outbox';

  /// The most events kept while offline (about a week of study).
  static const outboxLimit = 500;

  Future<void> _keep(String key, Object? json) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(key, jsonEncode({'savedAt': DateTime.now().toIso8601String(), 'data': json}));
    } catch (_) {
      // Keeping a copy is a convenience; reading must not fail over it.
    }
  }

  Future<(Object?, DateTime?)?> _kept(String key) async {
    try {
      final raw = (await SharedPreferences.getInstance()).getString(key);
      if (raw == null) return null;
      final j = jsonDecode(raw);
      if (j is! Map) return null;
      return (j['data'], DateTime.tryParse('${j['savedAt']}'));
    } catch (_) {
      return null;
    }
  }

  /// Reads live and keeps a copy; without a connection, answers with the copy.
  Future<Kept<Object?>> _getKept(String path, String key) async {
    try {
      final j = await api.get(path);
      await _keep(key, j);
      return Kept(j);
    } on ApiException catch (e) {
      if (!e.isNetwork) rethrow;
      final kept = await _kept(key);
      if (kept == null) rethrow;
      return Kept(kept.$1, savedAt: kept.$2 ?? DateTime.now());
    }
  }

  /// Today's goal, streak, routine, review cards, plugins and totals. Sends
  /// any events waiting from offline study first, so the numbers include them.
  Future<Kept<LearnToday>> today() async {
    await flush();
    final j = await _getKept('/playgrounds/today', _todayKey);
    return Kept(LearnToday.fromJson(mapOrEmpty(j.value)), savedAt: j.savedAt);
  }

  /// A plugin's lessons, steps and interview questions (kept for offline).
  Future<Kept<PluginContent>> content(String pluginId) async {
    final j = await _getKept('/playgrounds/${Uri.encodeComponent(pluginId)}/content', _contentKey(pluginId));
    return Kept(PluginContent.fromJson(mapOrEmpty(j.value)), savedAt: j.savedAt);
  }

  /// The copy of a plugin's content kept on this phone, if any.
  Future<PluginContent?> keptContent(String pluginId) async {
    final kept = await _kept(_contentKey(pluginId));
    final map = asMap(kept?.$1);
    return map == null ? null : PluginContent.fromJson(map);
  }

  /// Fetches the content of every installed plugin so it can be read with no
  /// connection later. Failures are ignored: the copies already kept stay.
  Future<void> keepForOffline(Iterable<String> pluginIds) async {
    for (final id in pluginIds) {
      try {
        await content(id);
      } catch (_) {
        // Next time.
      }
    }
  }

  // -- Events -----------------------------------------------------------

  Future<List<StepEvent>> _outbox() async {
    try {
      final raw = (await SharedPreferences.getInstance()).getString(_outboxKey);
      final list = raw == null ? const [] : jsonDecode(raw);
      return mapList(list).map(StepEvent.fromJson).toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> _saveOutbox(List<StepEvent> events) async {
    final prefs = await SharedPreferences.getInstance();
    final kept = events.length > outboxLimit ? events.sublist(events.length - outboxLimit) : events;
    if (kept.isEmpty) {
      await prefs.remove(_outboxKey);
    } else {
      await prefs.setString(_outboxKey, jsonEncode([for (final e in kept) e.toJson()]));
    }
  }

  /// Events waiting to be sent.
  Future<int> pending() async => (await _outbox()).length;

  Future<void> _post(StepEvent e) {
    final slash = e.stepKey.indexOf('/');
    final lesson = Uri.encodeComponent(e.stepKey.substring(0, slash < 0 ? 0 : slash));
    final step = Uri.encodeComponent(e.stepKey.substring(slash + 1));
    return api.post('/playgrounds/${Uri.encodeComponent(e.pluginId)}/steps/$lesson/$step/events', body: e.body);
  }

  /// Sends one event; without a connection it waits in the outbox. Other
  /// failures (a step the server refuses) are dropped: they would never go.
  Future<EventOutcome> send(StepEvent event) async {
    await flush();
    try {
      await _post(event);
      return EventOutcome.sent;
    } on ApiException catch (e) {
      if (!e.isNetwork) return EventOutcome.refused;
      final box = await _outbox();
      await _saveOutbox([...box, event]);
      return EventOutcome.waiting;
    }
  }

  bool _flushing = false;

  /// Sends the events kept offline, oldest first; stops at the first one
  /// that can't reach the server.
  Future<void> flush() async {
    if (_flushing) return;
    _flushing = true;
    try {
      final box = await _outbox();
      var sent = 0;
      for (final e in box) {
        try {
          await _post(e);
        } on ApiException catch (err) {
          if (err.isNetwork) break;
        }
        sent++;
      }
      if (sent > 0) await _saveOutbox(box.sublist(sent));
    } finally {
      _flushing = false;
    }
  }

  // -- The Review queue (docs/learn.md "The Review queue") -------------------

  static const _reviewKey = 'offerpath.learn.review';
  static const _gradesKey = 'offerpath.learn.review.grades';

  /// The last read or write of the waiting grades still going, if any.
  Future<void>? _gradesTurn;

  /// Runs [work] after the ones before it, so two never write over each other.
  Future<T> _inTurn<T>(Future<T> Function() work) async {
    final before = _gradesTurn;
    final done = Completer<void>();
    _gradesTurn = done.future;
    try {
      if (before != null) await before;
      return await work();
    } finally {
      if (identical(_gradesTurn, done.future)) _gradesTurn = null;
      done.complete();
    }
  }

  Future<List<WaitingGrade>> _grades() async {
    try {
      final raw = (await SharedPreferences.getInstance()).getString(_gradesKey);
      return mapList(raw == null ? null : jsonDecode(raw)).map(WaitingGrade.fromJson).toList();
    } catch (_) {
      return [];
    }
  }

  Future<void> _saveGrades(List<WaitingGrade> grades) async {
    final prefs = await SharedPreferences.getInstance();
    if (grades.isEmpty) {
      await prefs.remove(_gradesKey);
    } else {
      await prefs.setString(_gradesKey, jsonEncode([for (final g in grades) g.toJson()]));
    }
  }

  Future<dynamic> _postGrade(WaitingGrade g) => api.post('/review/cards/${Uri.encodeComponent(g.cardId)}/grade', body: g.body);

  /// Every review card, from every source. Grades that waited for a
  /// connection are sent first, so the cards come back rescheduled. Without a
  /// connection (or with [keptOnly], when the caller just found there is
  /// none), the copy kept on this phone.
  Future<Kept<ReviewQueue>> reviewQueue({bool keptOnly = false}) async {
    Kept<Object?>? j;
    if (keptOnly) {
      final kept = await _kept(_reviewKey);
      if (kept != null) j = Kept(kept.$1, savedAt: kept.$2 ?? DateTime.now());
    }
    j ??= await _getKept('/review/queue', _reviewKey);
    var queue = ReviewQueue.fromJson(mapOrEmpty(j.value));
    if (!j.offline && await _inTurn(() => _sendGrades(queue))) {
      j = await _getKept('/review/queue', _reviewKey);
      queue = ReviewQueue.fromJson(mapOrEmpty(j.value));
    }
    return Kept(queue, savedAt: j.savedAt);
  }

  /// Sends the waiting grades. A grade is sent only while its card still has
  /// the due date it was graded at: a card that moved on was graded already
  /// (a reply lost on the way, or another device), and grading it twice would
  /// push it too far out. Returns whether any was sent.
  Future<bool> _sendGrades(ReviewQueue fresh) async {
    final waiting = await _grades();
    if (waiting.isEmpty) return false;
    final due = {for (final c in fresh.cards) c.reviewKey};
    final left = <WaitingGrade>[];
    var sent = false;
    for (final g in waiting) {
      if (!due.contains(g.reviewKey)) continue;
      try {
        await _postGrade(g);
        sent = true;
      } on ApiException catch (e) {
        // A grade the server will never take is dropped, and its card shows
        // as due again; any other failure waits for the next time.
        if (!const {400, 404, 409, 422}.contains(e.status)) left.add(g);
      }
    }
    await _saveGrades(left);
    return sent;
  }

  /// The user's grade, or a [choice] on a recall card. With no connection it
  /// waits on the phone. Any other failure throws, so the card stays open and
  /// the user can try again.
  Future<ReviewGradeResult> gradeReview(ReviewQueueCard card, {ReviewGrade? grade, int? choice}) async {
    final g = WaitingGrade(cardId: card.id, reviewKey: card.reviewKey, grade: grade?.wire, choice: choice);
    try {
      final j = mapOrEmpty(await _postGrade(g));
      return ReviewGradeResult(correct: j['correct'] is bool ? j['correct'] as bool : null, correctIndex: j['correctIndex'] is num ? intOf(j['correctIndex']) : null);
    } on ApiException catch (e) {
      if (!e.isNetwork) rethrow;
      await _inTurn(() async => _saveGrades([...(await _grades()).where((w) => w.cardId != card.id), g]));
      final right = card.card?.correctIndex;
      return ReviewGradeResult(waiting: true, correct: choice == null ? null : choice == right, correctIndex: right);
    }
  }

  /// Takes a card out of the queue. One that is gone already is fine.
  Future<void> removeReview(ReviewQueueCard card) async {
    try {
      await api.delete('/review/cards/${Uri.encodeComponent(card.id)}');
    } on ApiException catch (e) {
      if (e.status != 404) rethrow;
    }
  }

  /// What was reviewed on this phone and still waits to be sent: the review
  /// keys of graded cards, and `plugin/lesson/step` of passed steps.
  Future<({Set<String> grades, Set<String> steps})> waitingReviews() async => (
    grades: {for (final g in await _inTurn(_grades)) g.reviewKey},
    steps: {
      for (final e in await _outbox())
        if (e.type == 'PASS') '${e.pluginId}/${e.stepKey}',
    },
  );

  // -- AI: explain it back -------------------------------------------------

  /// Grades an explanation of a step with line-by-line corrections, through
  /// the same AI routing as interview prep (Claude first, then the user's
  /// OpenAI key). The endpoint is phase 2's (`POST .../explain`).
  Future<ExplainGrade> explainBack({
    required String pluginId,
    required String stepKey,
    required String answer,
    required bool spoken,
    required String question,
    List<String> keyPoints = const [],
    Map<String, String?> stepContext = const {},
  }) async {
    final slash = stepKey.indexOf('/');
    final lesson = Uri.encodeComponent(stepKey.substring(0, slash < 0 ? 0 : slash));
    final step = Uri.encodeComponent(stepKey.substring(slash + 1));
    final j = await api.post(
      '/playgrounds/${Uri.encodeComponent(pluginId)}/steps/$lesson/$step/explain',
      body: {
        'mode': 'explain-back',
        // The step's own text, as the server's grader needs it (pluginTitle, lessonTitle, stepTitle, …).
        'step': {for (final e in stepContext.entries) if (e.value != null) e.key: e.value},
        'answer': answer.trim(),
        'spoken': spoken,
        'question': question,
        if (keyPoints.isNotEmpty) 'keyPoints': keyPoints,
      },
      timeout: ApiClient.aiTimeout,
    );
    if (j is! Map) throw const ApiException(status: 0, type: 'bad-reply', title: 'Unexpected reply from the server.');
    return ExplainGrade.fromJson(j.cast<String, dynamic>());
  }

  /// Whether a recording can be written down on the server (an OpenAI key is saved).
  Future<bool> speechAvailable() async {
    try {
      final j = await api.get('/interview-preps/speech');
      return j is Map && j['available'] == true;
    } catch (_) {
      return false;
    }
  }

  /// A recorded answer to text, with the user's OpenAI key; the audio is not kept.
  Future<String> transcribe(List<int> audio, String mimeType, {String? context}) async {
    final j = await api.post('/interview-preps/speech/transcribe', body: {'audioBase64': base64Encode(audio), 'mimeType': mimeType, 'context': ?context}, timeout: const Duration(seconds: 90));
    return j is Map ? str(j['text']).trim() : '';
  }
}
