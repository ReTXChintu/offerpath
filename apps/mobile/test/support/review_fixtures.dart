/// Review queue replies shaped like the API's `ReviewQueueView`
/// (`packages/playgrounds/src/loop/queue.ts`).
library;

const reviewPast = '2026-12-01T00:00:00.000Z';
const reviewFuture = '2099-01-01T00:00:00.000Z';

Map<String, Object?> _row(String id, String source, String pluginId, String stepId, String reason, String dueAt, int repetitions, int intervalDays, Map<String, Object?>? card) => {
  'id': id,
  'source': source,
  'pluginId': pluginId,
  'stepId': stepId,
  'reason': reason,
  'dueAt': dueAt,
  'easeFactor': 2.5,
  'repetitions': repetitions,
  'intervalDays': intervalDays,
  'lapses': 0,
  'hasVariant': false,
  'card': card,
  'createdAt': reviewPast,
};

/// A card from anywhere but a lesson step.
Map<String, Object?> reviewCardJson({
  String id = 'c1',
  String source = 'prep',
  String title = 'Cache stampede',
  String prompt = 'How do you stop a cache stampede?',
  String? answer = 'Lock per key, and serve the old value while one request refreshes it.',
  String? said = 'I would add more servers.',
  String? note = 'You missed: a lock per key.',
  String? sourceLabel = 'From the prep · Gravity · 4/10',
  String dueAt = reviewPast,
  int repetitions = 1,
  int intervalDays = 1,
  List<String>? options,
  int? correctIndex,
  String? explanation,
  Map<String, Object?>? link,
  Map<String, Object?>? lesson,
}) => _row(id, source, '@$source', 'ref-$id', 'LOW_SCORE', dueAt, repetitions, intervalDays, {
  'title': title,
  'prompt': prompt,
  'answer': answer,
  'said': said,
  'note': note,
  'options': options,
  'correctIndex': correctIndex,
  'explanation': explanation,
  'sourceLabel': sourceLabel,
  'prepId': 'p1',
  'link': link,
  'lesson': lesson,
});

Map<String, Object?> recallCardJson({String id = 'r1', int? correctIndex = 1}) => reviewCardJson(
  id: id,
  source: 'recall',
  title: 'Closures',
  prompt: 'What does a closure keep?',
  answer: null,
  said: null,
  note: null,
  sourceLabel: 'From Recall · JavaScript',
  options: ['Its own copy of the code', 'The variables around it', 'Nothing'],
  correctIndex: correctIndex,
  explanation: 'It keeps the scope it was made in.',
);

/// A lesson step; `joins/count` is a code step, `joins/read-me` is read,
/// `joins/guess` is a prediction.
Map<String, Object?> pluginCardJson({String id = 's1', String step = 'joins/count', String reason = 'HINT', String dueAt = reviewPast, Map<String, Object?>? card}) =>
    _row(id, 'plugin', 'sql', step, reason, dueAt, 1, 1, card);

Map<String, Object?> reviewQueueJson(List<Map<String, Object?>> cards) => {
  'cards': cards,
  'due': cards.where((c) => c['dueAt'] == reviewPast).length,
  'bySource': <String, int>{},
};
