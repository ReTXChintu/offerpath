import 'dart:math' as math;

import '../learn/play/tutor_policy.dart';
import '../models/playgrounds.dart';
import '../models/review_queue.dart';

/// The Review queue's rules on the phone, the same as the desktop's
/// (`packages/playgrounds/src/loop/queue.ts`, `packages/learn` `review/data.ts`).
/// Pure: the clock is always passed in.

/// About a minute a card on the phone: cards are read and said, not typed.
const reviewMinutesPerCard = 1;

/// Below this score out of 10 an interview answer goes to Review; from it
/// on, answering a due card's question again counts as reviewing it.
const lowAnswerScore = 6;

/// The filter's and the list's name for a source.
String reviewSourceName(ReviewSource s) => switch (s) {
  ReviewSource.plugin => 'Lessons',
  ReviewSource.prep => 'Prep answers',
  ReviewSource.mock => 'Mock interviews',
  ReviewSource.explain => 'Explain it back',
  ReviewSource.practice => 'Practice',
  ReviewSource.recall => 'Recall',
  ReviewSource.other => 'Other',
};

/// A card's label when the server gave none.
String _defaultLabel(ReviewSource s) => switch (s) {
  ReviewSource.plugin => 'From a lesson',
  ReviewSource.prep => 'From the prep',
  ReviewSource.mock => 'From a mock interview',
  ReviewSource.explain => 'From explain it back',
  ReviewSource.practice => 'From practice',
  ReviewSource.recall => 'From Recall',
  ReviewSource.other => 'From Offerpath',
};

String _stepReason(String reason) => switch (reason) {
  'FAILED' => 'From a lesson: red checks',
  'HINT' => 'From a lesson: you used a hint',
  'SOLUTION' => 'From a lesson: you saw the solution',
  'EXPLAIN_LOW' => 'From explain it back',
  'UPDATED' => 'The lesson changed',
  _ => 'From a lesson',
};

/// A card with the words it shows, its texts already through the tutor
/// policy's guard ([proseOnly]: no code). A recall question is not guarded:
/// it is the concept's stored question, and its code is what it asks about.
class ShownReview {
  const ShownReview({required this.view, required this.title, required this.prompt, required this.sourceLabel});

  final ReviewQueueCard view;
  final String title;
  final String prompt;

  /// "From the prep · Gravity · 4/10", "From a lesson: red checks · SQL".
  final String sourceLabel;

  /// A lesson step: reviewed by doing the step, never self-graded.
  bool get byStep => view.source == ReviewSource.plugin;

  /// The step a plugin card opens; null for other cards.
  StepTarget? get step {
    if (!byStep) return null;
    final slash = view.stepId.indexOf('/');
    if (slash <= 0) return null;
    return StepTarget(pluginId: view.pluginId, lessonId: view.stepId.substring(0, slash), stepId: view.stepId.substring(slash + 1));
  }
}

String _words(String id) {
  final w = id.replaceAll(RegExp(r'[-_]+'), ' ').trim();
  return w.isEmpty ? 'Lesson step' : w[0].toUpperCase() + w.substring(1);
}

/// What a card shows, with a lesson step's titles filled in from the plugin
/// [content] on the phone, else from Learn's day. Null when this app can't
/// show it: a card with no question (a newer kind than this app knows).
ShownReview? showReview(ReviewQueueCard view, {LearnToday? today, PluginContent? content}) {
  final card = view.card;
  if (view.source == ReviewSource.plugin) {
    if (!view.stepId.contains('/')) return null;
    final found = content?.find(view.stepId);
    final listed = today?.review.where((r) => r.target.pluginId == view.pluginId && r.target.key == view.stepId).firstOrNull;
    final plugin = content?.title ?? today?.plugin(view.pluginId)?.title ?? _words(view.pluginId);
    final title = _or(card?.title, found?.$2.title ?? listed?.title.split(' · ').last ?? _words(view.stepId.split('/').last));
    return ShownReview(view: view, title: proseOnly(title), prompt: proseOnly(card?.prompt ?? ''), sourceLabel: '${card?.sourceLabel ?? _stepReason(view.reason)} · $plugin');
  }
  if (card == null || card.prompt.trim().isEmpty) return null;
  return ShownReview(view: view, title: proseOnly(_or(card.title, 'Review')), prompt: view.source == ReviewSource.recall ? card.prompt : proseOnly(card.prompt), sourceLabel: card.sourceLabel ?? _defaultLabel(view.source));
}

String _or(String? text, String fallback) => text == null || text.trim().isEmpty ? fallback : text;

/// The cards by source, in the desktop's order, sources with none left out.
Map<ReviewSource, int> countBySource(Iterable<ShownReview> cards) => {
  for (final s in ReviewSource.values)
    if (cards.any((c) => c.view.source == s)) s: cards.where((c) => c.view.source == s).length,
};

// -- Spacing (SM-2, packages/shared spaced-repetition.ts) ------------------------

/// In how many days a grade brings the card back. The server schedules it;
/// this only lets each button say when.
int reviewIntervalDays(ReviewQueueCard c, ReviewGrade grade) {
  final q = switch (grade) {
    ReviewGrade.missed => 1,
    ReviewGrade.almost => 3,
    ReviewGrade.gotIt => 5,
  };
  if (q < 3) return 1;
  final ease = math.max(1.3, c.easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
  final days = switch (c.repetitions + 1) {
    1 => 1,
    2 => 6,
    _ => (c.intervalDays * ease).round(),
  };
  return days.clamp(1, 180);
}

/// "tomorrow", "in 6 days".
String inDays(int days) => days <= 1 ? 'tomorrow' : 'in $days days';

/// When a card that isn't due comes back.
String reviewDueLabel(DateTime dueAt, DateTime now) {
  final left = dueAt.difference(now);
  if (left <= Duration.zero) return 'due now';
  return inDays((left.inMilliseconds / Duration.millisecondsPerDay).ceil());
}

// -- Where "Retry" goes ------------------------------------------------------------

enum ReviewPlaceKind { step, prepQuestion, prep, mock, call, room }

/// A place on the phone a card's link opens.
class ReviewPlace {
  const ReviewPlace(this.kind, this.label, {this.id = '', this.questionId, this.step});

  final ReviewPlaceKind kind;
  final String label;

  /// The prep, mock interview, call or room.
  final String id;
  final String? questionId;
  final StepTarget? step;
}

/// The phone's page for a card's link; null when it only exists on the
/// desktop and the web (or the link is from a newer version).
ReviewPlace? reviewPlace(ReviewLink? link) {
  if (link == null) return null;
  switch (link.kind) {
    case 'step':
      if (link.pluginId == null || link.lessonId == null || link.stepId == null) return null;
      return ReviewPlace(ReviewPlaceKind.step, 'Open the lesson', step: StepTarget(pluginId: link.pluginId!, lessonId: link.lessonId!, stepId: link.stepId!));
    case 'prep-question':
      if (link.prepId == null) return null;
      return ReviewPlace(ReviewPlaceKind.prepQuestion, 'Answer it again in the interview', id: link.prepId!, questionId: link.questionId);
    case 'mock':
      return link.interviewId == null ? null : ReviewPlace(ReviewPlaceKind.mock, 'Open the mock report', id: link.interviewId!);
    case 'path':
      final uri = Uri.tryParse(link.path ?? '');
      if (uri == null) return null;
      final parts = uri.pathSegments.where((p) => p.isNotEmpty).toList();
      final prep = uri.queryParameters['prepId'];
      switch (parts) {
        case ['practice-call', final id]:
          return ReviewPlace(ReviewPlaceKind.call, link.label ?? 'Open the call review', id: id);
        case ['practice-room', final id]:
          return ReviewPlace(ReviewPlaceKind.room, link.label ?? 'Open the room review', id: id);
        case ['mock-interview', final id]:
          return ReviewPlace(ReviewPlaceKind.mock, link.label ?? 'Open the mock report', id: id);
        case ['interview' || 'interview-prep', final id, ...]:
          return ReviewPlace(ReviewPlaceKind.prep, link.label ?? 'Open the interview', id: id);
      }
      return prep == null || prep.isEmpty ? null : ReviewPlace(ReviewPlaceKind.prep, link.label ?? 'Open the interview', id: prep);
  }
  return null;
}
