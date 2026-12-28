import '../models/application.dart';
import '../models/interview_prep.dart';
import '../models/playgrounds.dart';
import 'review.dart';

/// "Start my day" on the phone (the redesign's flow 1, phone version): a
/// 10-minute plan that plays as a list. Needs you first, then Review, then
/// one weak answer, then a short lesson. Built on the phone from what it
/// already reads (the applications, Learn's day and the preps), so it needs
/// no new endpoint. Pure: no clock, no I/O; [buildDayPlan] is tested alone.

enum DayBlockKind { needsYou, review, weakAnswer, lesson }

/// One block of the plan.
class DayBlock {
  const DayBlock({
    required this.kind,
    required this.title,
    required this.minutes,
    this.detail,
    this.applicationIds = const [],
    this.reviewCards = const [],
    this.prepId,
    this.question,
    this.target,
  });

  final DayBlockKind kind;
  final String title;
  final int minutes;
  final String? detail;

  /// Needs you: the applications, in the order they're shown.
  final List<String> applicationIds;

  /// Review: the cards taken today (the rest wait for tomorrow).
  final List<ShownReview> reviewCards;

  /// Weak answer: the prep and the question to answer again.
  final String? prepId;
  final PrepQuestion? question;

  /// Lesson: the step it opens.
  final StepTarget? target;

  /// The stable key of a block in a day (what "done" is kept by).
  String get key => kind.name;
}

class DayPlan {
  const DayPlan(this.blocks);

  final List<DayBlock> blocks;

  int get minutes => blocks.fold(0, (sum, b) => sum + b.minutes);
  bool get isEmpty => blocks.isEmpty;
}

/// The plan's length: the phone version of the day is ten minutes.
const dayPlanMinutes = 10;

/// A weak answer counts below this score (out of 10): "Almost" and "Missed".
const weakAnswerBelow = 7.0;

/// The weakest answered question in the soonest interview that has one
/// (preps are expected soonest first, as `upcomingPreps` gives them).
(Prep, PrepQuestion)? weakestAnswer(Iterable<Prep> preps) {
  for (final prep in preps) {
    PrepQuestion? worst;
    for (final q in prep.questions) {
      final s = q.score;
      if (s == null || s >= weakAnswerBelow) continue;
      if (worst == null || s < worst.score!) worst = q;
    }
    if (worst != null) return (prep, worst);
  }
  return null;
}

String _plural(int n, String one, [String? many]) => '$n ${n == 1 ? one : (many ?? '${one}s')}';

/// Builds today's 10-minute plan.
///
/// - [applications]: everything synced; approvals (READY_FOR_REVIEW) and
///   open questions (WAITING_FOR_USER with questions) make "Needs you".
/// - [learn]: Learn's day (`GET /playgrounds/today`): the routine's next
///   lesson step.
/// - [review]: the due cards of the one Review queue, from every source: the
///   same list Study counts. Cards the phone can finish are played first; a
///   lesson step often needs the desktop, so those come after.
/// - [preps]: upcoming preps, soonest first: the weakest answer comes from them.
DayPlan buildDayPlan({Iterable<ApplicationListItem> applications = const [], LearnToday? learn, List<ShownReview> review = const [], Iterable<Prep> preps = const []}) {
  final approvals = applications.where((i) => i.application.status == 'READY_FOR_REVIEW').toList();
  final questions = applications.where((i) => i.application.status == 'WAITING_FOR_USER' && i.application.pendingQuestions.isNotEmpty).toList();
  final waiting = approvals.length + questions.length;

  final cards = [...review.where((c) => !c.byStep), ...review.where((c) => c.byStep)];
  final weak = weakestAnswer(preps);
  final lessonEntry = learn?.routine.where((e) => e.kind != 'review' && e.kind != 'mission').firstOrNull;
  final lessonTarget = lessonEntry?.target ?? learn?.plugins.map((p) => p.next).whereType<StepTarget>().firstOrNull;

  // Minutes: needs you 1-3, the weak answer 3, the lesson 2-4, review gets
  // the rest at about a minute a card. Never more than ten in all.
  final needsMin = waiting == 0 ? 0 : (waiting / 2).ceil().clamp(1, 3);
  final weakMin = weak == null ? 0 : 3;
  final reviewFloor = cards.isEmpty ? 0 : 1;
  var lessonMin = 0;
  if (lessonTarget != null) {
    final room = dayPlanMinutes - needsMin - weakMin - reviewFloor;
    final wanted = cards.isEmpty ? (lessonEntry?.minutes ?? 4) : 4;
    lessonMin = wanted.clamp(2, room < 2 ? 2 : room);
    if (room < 2) lessonMin = 0;
  }
  final reviewRoom = dayPlanMinutes - needsMin - weakMin - lessonMin;
  final taken = cards.take(reviewRoom < 1 ? 0 : reviewRoom ~/ reviewMinutesPerCard).toList();

  final blocks = <DayBlock>[];
  if (waiting > 0) {
    final title = switch ((approvals.length, questions.length)) {
      (final a, 0) => 'Approve ${_plural(a, 'job')}',
      (0, final q) => 'Answer ${_plural(q, 'question')}',
      (final a, final q) => 'Approve ${_plural(a, 'job')}, answer ${_plural(q, 'question')}',
    };
    blocks.add(DayBlock(
      kind: DayBlockKind.needsYou,
      title: title,
      minutes: needsMin,
      detail: 'One at a time, in your Inbox',
      applicationIds: [for (final i in [...approvals, ...questions]) i.application.id],
    ));
  }
  if (taken.isNotEmpty) {
    blocks.add(DayBlock(
      kind: DayBlockKind.review,
      title: taken.length == cards.length ? 'Review ${_plural(cards.length, 'card')}' : 'Review ${taken.length} of ${cards.length} cards',
      minutes: taken.length * reviewMinutesPerCard,
      detail: taken.map((c) => c.title).take(2).join(' · '),
      reviewCards: taken,
    ));
  }
  if (weak != null) {
    final (prep, q) = weak;
    blocks.add(DayBlock(
      kind: DayBlockKind.weakAnswer,
      title: 'Answer again: ${q.question}',
      minutes: weakMin,
      detail: '${prep.company ?? prep.title} · ${q.score!.toStringAsFixed(q.score! % 1 == 0 ? 0 : 1)}/10 last time',
      prepId: prep.id,
      question: q,
    ));
  }
  if (lessonTarget != null && lessonMin > 0) {
    final plugin = learn?.plugin(lessonTarget.pluginId);
    blocks.add(DayBlock(
      kind: DayBlockKind.lesson,
      title: (lessonEntry?.title.isNotEmpty ?? false) ? lessonEntry!.title : 'Keep reading${plugin == null ? '' : ': ${plugin.title}'}',
      minutes: lessonMin,
      detail: plugin == null ? 'A short lesson' : '${plugin.title} · a short lesson',
      target: lessonTarget,
    ));
  }
  return DayPlan(blocks);
}
