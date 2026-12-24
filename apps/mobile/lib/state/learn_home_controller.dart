import 'dart:async';

import 'package:flutter/foundation.dart';

import '../learn/ui.dart';
import '../models/playgrounds.dart';
import '../services/learn_api.dart';

/// The phone's new Learn (playground plugins): today's goal, streak and
/// routine, the review cards, the installed plugins and their content.
/// Everything read is kept on the phone, so Learn works offline; [savedAt]
/// says when the copy shown was saved.
class LearnHomeController extends ChangeNotifier {
  LearnHomeController(this.api);

  final LearnApi api;

  LearnToday? today;
  DateTime? savedAt;
  bool loading = false;
  Object? error;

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
    } finally {
      loading = false;
      notifyListeners();
    }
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
  Future<void> record(StepEvent event, {bool refreshAfter = true}) async {
    await api.send(event);
    if (refreshAfter) await refresh();
  }

  String? get errorMessage => error == null ? null : learnErrorMessage(error);
}
