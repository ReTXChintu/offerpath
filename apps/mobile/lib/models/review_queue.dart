import 'json.dart';

/// The one Review queue (docs/learn.md "The Review queue"), as
/// `GET /review/queue` sends it (`packages/playgrounds/src/loop/queue.ts`).

/// Where a card comes from. [other] is a source this app version doesn't
/// know yet: its card still shows, with the label the server gave it.
enum ReviewSource { plugin, prep, mock, explain, practice, recall, other }

ReviewSource reviewSourceOf(dynamic source, String pluginId) {
  final raw = optStr(source) ?? (pluginId.startsWith('@') ? pluginId.substring(1) : 'plugin');
  return switch (raw) {
    'plugin' => ReviewSource.plugin,
    'prep' => ReviewSource.prep,
    'mock' => ReviewSource.mock,
    'explain' => ReviewSource.explain,
    'practice' => ReviewSource.practice,
    'recall' => ReviewSource.recall,
    _ => ReviewSource.other,
  };
}

/// Where a card's "Retry" goes: a lesson step, a prep question, a mock
/// interview, or any page of the desktop app by its path.
class ReviewLink {
  const ReviewLink({required this.kind, this.pluginId, this.lessonId, this.stepId, this.prepId, this.questionId, this.interviewId, this.path, this.label});

  factory ReviewLink.fromJson(Map<String, dynamic> j) => ReviewLink(
    kind: str(j['kind']),
    pluginId: optStr(j['pluginId']),
    lessonId: optStr(j['lessonId']),
    stepId: optStr(j['stepId']),
    prepId: optStr(j['prepId']),
    questionId: optStr(j['questionId']),
    interviewId: optStr(j['interviewId']),
    path: optStr(j['path']),
    label: optStr(j['label']),
  );

  /// `step`, `prep-question`, `mock` or `path`.
  final String kind;
  final String? pluginId;
  final String? lessonId;
  final String? stepId;
  final String? prepId;
  final String? questionId;
  final String? interviewId;
  final String? path;
  final String? label;
}

/// The plugin lesson step that teaches a card's topic ("Practise it in Learn").
class ReviewLesson {
  const ReviewLesson({required this.pluginId, required this.lessonId, required this.stepId, required this.name});

  final String pluginId;
  final String lessonId;
  final String stepId;
  final String name;
}

ReviewLesson? _lesson(Map<String, dynamic>? j) {
  final plugin = optStr(j?['pluginId']), lesson = optStr(j?['lessonId']), step = optStr(j?['stepId']);
  if (plugin == null || lesson == null || step == null) return null;
  return ReviewLesson(pluginId: plugin, lessonId: lesson, stepId: step, name: str(j?['name'], 'the lesson'));
}

/// What a card shows.
class ReviewCardContent {
  const ReviewCardContent({
    this.title = '',
    this.prompt = '',
    this.answer,
    this.said,
    this.note,
    this.options = const [],
    this.correctIndex,
    this.explanation,
    this.sourceLabel,
    this.prepId,
    this.link,
    this.lesson,
  });

  factory ReviewCardContent.fromJson(Map<String, dynamic> j) => ReviewCardContent(
    title: str(j['title']),
    prompt: str(j['prompt']),
    answer: optStr(j['answer']),
    said: optStr(j['said']),
    note: optStr(j['note']),
    options: strList(j['options']),
    correctIndex: j['correctIndex'] is num ? intOf(j['correctIndex']) : null,
    explanation: optStr(j['explanation']),
    sourceLabel: optStr(j['sourceLabel']),
    prepId: optStr(j['prepId']),
    link: asMap(j['link']) == null ? null : ReviewLink.fromJson(asMap(j['link'])!),
    lesson: _lesson(asMap(j['lesson'])),
  );

  final String title;

  /// The question to answer again.
  final String prompt;

  /// The right answer, or a stronger one than the user gave.
  final String? answer;

  /// What the user said that time, in their own words.
  final String? said;

  /// Why it came back: what was missed.
  final String? note;

  /// Recall cards: the choices and the right one.
  final List<String> options;
  final int? correctIndex;
  final String? explanation;

  /// "From your mock · Gravity · 4/10".
  final String? sourceLabel;
  final String? prepId;
  final ReviewLink? link;
  final ReviewLesson? lesson;
}

/// One card, with its SM-2 state (so the buttons can say when it comes back).
class ReviewQueueCard {
  const ReviewQueueCard({
    required this.id,
    required this.source,
    required this.dueAt,
    this.pluginId = '',
    this.stepId = '',
    this.reason = '',
    this.easeFactor = 2.5,
    this.repetitions = 0,
    this.intervalDays = 0,
    this.lapses = 0,
    this.hasVariant = false,
    this.card,
  });

  factory ReviewQueueCard.fromJson(Map<String, dynamic> j) {
    final pluginId = str(j['pluginId']);
    return ReviewQueueCard(
      id: str(j['id']),
      source: reviewSourceOf(j['source'], pluginId),
      // A card with no readable date is due: better seen than lost.
      dueAt: dateOf(j['dueAt']) ?? epoch,
      pluginId: pluginId,
      stepId: str(j['stepId']),
      reason: str(j['reason']),
      easeFactor: doubleOrNull(j['easeFactor']) ?? 2.5,
      repetitions: intOf(j['repetitions']),
      intervalDays: intOf(j['intervalDays']),
      lapses: intOf(j['lapses']),
      hasVariant: boolOf(j['hasVariant']),
      card: asMap(j['card']) == null ? null : ReviewCardContent.fromJson(asMap(j['card'])!),
    );
  }

  final String id;
  final ReviewSource source;
  final DateTime dueAt;

  /// Plugin cards: the plugin and `lessonId/stepId`. Others: `@<source>` and their own id.
  final String pluginId;
  final String stepId;

  /// Plugin cards: FAILED, HINT, SOLUTION, EXPLAIN_LOW or UPDATED.
  final String reason;
  final double easeFactor;
  final int repetitions;
  final int intervalDays;
  final int lapses;
  final bool hasVariant;
  final ReviewCardContent? card;

  bool isDue(DateTime now) => !dueAt.isAfter(now);

  /// One review of one card: a graded card gets a new due date, so the same
  /// key is never graded twice.
  String get reviewKey => '$id|${dueAt.toUtc().millisecondsSinceEpoch}';
}

/// Every card, in the server's order: due first, an upcoming interview's
/// first among them.
class ReviewQueue {
  const ReviewQueue(this.cards);

  factory ReviewQueue.fromJson(Map<String, dynamic> j) => ReviewQueue(mapList(j['cards']).map(ReviewQueueCard.fromJson).where((c) => c.id.isNotEmpty).toList());

  final List<ReviewQueueCard> cards;
}

/// The user's grade after "Show the answer".
enum ReviewGrade {
  missed('missed', 'Missed'),
  almost('almost', 'Almost'),
  gotIt('got-it', 'Got it');

  const ReviewGrade(this.wire, this.label);

  /// As the API takes it.
  final String wire;
  final String label;
}

/// A grade given with no connection, kept on the phone until it is sent.
class WaitingGrade {
  const WaitingGrade({required this.cardId, required this.reviewKey, this.grade, this.choice});

  factory WaitingGrade.fromJson(Map<String, dynamic> j) =>
      WaitingGrade(cardId: str(j['cardId']), reviewKey: str(j['reviewKey']), grade: optStr(j['grade']), choice: j['choice'] is num ? intOf(j['choice']) : null);

  final String cardId;

  /// [ReviewQueueCard.reviewKey] when it was graded.
  final String reviewKey;
  final String? grade;
  final int? choice;

  Map<String, dynamic> toJson() => {'cardId': cardId, 'reviewKey': reviewKey, 'grade': ?grade, 'choice': ?choice};

  /// The request body: a grade, or the choice on a recall card.
  Map<String, dynamic> get body => {'grade': ?grade, 'choice': ?choice};
}

/// How a grade went. [waiting]: no connection, so it is kept on the phone
/// and sent later. [correct] and [correctIndex] are for a recall card.
class ReviewGradeResult {
  const ReviewGradeResult({this.waiting = false, this.correct, this.correctIndex});

  final bool waiting;
  final bool? correct;
  final int? correctIndex;
}
