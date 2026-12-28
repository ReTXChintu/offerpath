import '../models/playgrounds.dart';

/// Explain it back on the phone's Study tab picks one idea to say aloud.

bool _explainable(PlayStep s) => s.kind == 'explain' || (s.concept != null && s.concept!.trim().isNotEmpty);

/// The places to look for an idea, best first: the review cards (ideas that
/// were hard), the routine's steps, then the step just before each plugin's
/// next one (the idea most recently learned).
List<StepTarget> explainCandidates(LearnToday today) => [
      for (final r in today.review) r.target,
      for (final e in today.routine)
        if (e.kind != 'mission') e.target,
      for (final p in today.plugins)
        if (p.next != null) p.next!,
    ];

/// The step to explain back, with its plugin and lesson, from the plugin
/// contents on hand ([contents] by plugin id). For a plugin's next step the
/// step before it is preferred, since it was just learned.
(PluginContent, PlayLesson, PlayStep)? pickExplainStep(LearnToday today, Map<String, PluginContent> contents) {
  final nexts = {for (final p in today.plugins) if (p.next != null) '${p.pluginId}:${p.next!.key}'};
  for (final t in explainCandidates(today)) {
    final content = contents[t.pluginId];
    final found = content?.find(t.key);
    if (content == null || found == null) continue;
    final (lesson, step, place) = found;
    if (nexts.contains('${t.pluginId}:${t.key}') && place > 1) {
      final before = lesson.steps[place - 2];
      if (_explainable(before)) return (content, lesson, before);
    }
    if (_explainable(step)) return (content, lesson, step);
  }
  return null;
}
