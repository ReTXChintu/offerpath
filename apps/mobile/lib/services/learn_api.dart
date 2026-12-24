import 'dart:async';
import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../models/json.dart';
import '../models/playgrounds.dart';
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

/// Learn's playground plugins on the phone (docs/learn.md, plan phase 7).
///
/// - Learn's day and each installed plugin's reading content are kept on
///   the phone, as interview preps are, so Learn opens with no connection.
/// - Step events (time, hints, passes) go to the API; without a connection
///   they wait in an outbox on the phone and are sent on the next call.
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
  Future<void> send(StepEvent event) async {
    await flush();
    try {
      await _post(event);
    } on ApiException catch (e) {
      if (!e.isNetwork) return;
      final box = await _outbox();
      await _saveOutbox([...box, event]);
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
