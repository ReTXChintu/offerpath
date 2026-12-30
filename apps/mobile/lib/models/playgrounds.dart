import 'interview_prep.dart' show PrepFeedback;
import 'json.dart';

/// Learn's playground plugins on the phone (docs/learn.md, plan phase 7).
/// The API sends Learn's day (`GET /playgrounds/today`) and each installed
/// plugin's reading content (`GET /playgrounds/:id/content`); the phone has
/// no runner, so code steps come with read-and-predict questions.

/// One learning day (06:00 to 06:00).
class StudyDay {
  const StudyDay({required this.date, this.minutes = 0, this.steps = 0, this.goalMet = false});

  factory StudyDay.fromJson(Map<String, dynamic> j) => StudyDay(date: str(j['date']), minutes: intOf(j['minutes']), steps: intOf(j['steps']), goalMet: boolOf(j['goalMet']));

  /// `YYYY-MM-DD`.
  final String date;
  final int minutes;
  final int steps;
  final bool goalMet;
}

class LearnStreak {
  const LearnStreak({this.current = 0, this.freeDaysLeft = 0, this.metToday = false});

  factory LearnStreak.fromJson(Map<String, dynamic> j) => LearnStreak(current: intOf(j['current']), freeDaysLeft: intOf(j['freeDaysLeft']), metToday: boolOf(j['metToday']));

  /// Days in a row the goal was met (a free day bridges one gap a week).
  final int current;
  final int freeDaysLeft;
  final bool metToday;
}

/// What a routine item or review card opens.
class StepTarget {
  const StepTarget({required this.pluginId, required this.lessonId, required this.stepId});

  factory StepTarget.fromJson(Map<String, dynamic> j) => StepTarget(pluginId: str(j['pluginId']), lessonId: str(j['lessonId']), stepId: str(j['stepId']));

  final String pluginId;
  final String lessonId;
  final String stepId;

  /// `lessonId/stepId`, the step's key in its plugin.
  String get key => '$lessonId/$stepId';
}

/// One line of today's routine.
class RoutineEntry {
  const RoutineEntry({required this.kind, required this.key, required this.title, required this.minutes, required this.target, this.detail});

  factory RoutineEntry.fromJson(Map<String, dynamic> j) => RoutineEntry(
    kind: str(j['kind'], 'next'),
    key: str(j['key']),
    title: str(j['title']),
    minutes: intOf(j['minutes'], 4),
    detail: optStr(j['detail']),
    target: StepTarget.fromJson(mapOrEmpty(j['target'])),
  );

  /// `mission`, `continue`, `review`, `interview`, `focus` or `next`.
  final String kind;
  final String key;
  final String title;
  final int minutes;
  final String? detail;
  final StepTarget target;
}

/// A due review item, with the step it opens.
class ReviewCard {
  const ReviewCard({required this.target, required this.title, required this.reason, this.dueAt});

  factory ReviewCard.fromJson(Map<String, dynamic> j) => ReviewCard(target: StepTarget.fromJson(j), title: str(j['title']), reason: str(j['reason']), dueAt: dateOf(j['dueAt']));

  final StepTarget target;
  final String title;

  /// `FAILED`, `HINT`, `SOLUTION`, `EXPLAIN_LOW` or `UPDATED`.
  final String reason;
  final DateTime? dueAt;

  String get why => switch (reason) {
    'FAILED' => 'The checks failed a few times',
    'HINT' => 'You needed a hint',
    'SOLUTION' => 'You looked at the answer',
    'EXPLAIN_LOW' => 'Your explanation was weak',
    'UPDATED' => 'The lesson changed',
    _ => 'Due today',
  };
}

/// An installed plugin with how far the user is.
class PluginSummary {
  const PluginSummary({required this.pluginId, required this.title, this.summary = '', this.phone = 'read-and-predict', this.version = '', this.done = 0, this.total = 0, this.percent = 0, this.next});

  factory PluginSummary.fromJson(Map<String, dynamic> j) => PluginSummary(
    pluginId: str(j['pluginId']),
    title: str(j['title']),
    summary: str(j['summary']),
    phone: str(j['phone'], 'read-and-predict'),
    version: str(j['version']),
    done: intOf(j['done']),
    total: intOf(j['total']),
    percent: intOf(j['percent']),
    next: asMap(j['next']) == null ? null : StepTarget.fromJson(asMap(j['next'])!),
  );

  final String pluginId;
  final String title;
  final String summary;

  /// What works on the phone: `full`, `read-and-predict` or `none`.
  final String phone;
  final String version;
  final int done;
  final int total;
  final int percent;
  final StepTarget? next;
}

class SkillReadiness {
  const SkillReadiness({required this.skill, this.percent = 0, this.covered = false});

  factory SkillReadiness.fromJson(Map<String, dynamic> j) => SkillReadiness(skill: str(j['skill']), percent: intOf(j['percent']), covered: boolOf(j['covered']));

  final String skill;
  final int percent;

  /// False when no plugin teaches this skill yet.
  final bool covered;
}

/// Everything the phone's Learn shows for today (`GET /playgrounds/today`).
class LearnToday {
  const LearnToday({
    this.goalMinutes = 20,
    this.today = const StudyDay(date: ''),
    this.streak = const LearnStreak(),
    this.days = const [],
    this.routine = const [],
    this.routineMinutes = 0,
    this.review = const [],
    this.plugins = const [],
    this.goalLabel = '',
    this.goalSkills = const [],
    this.readiness = const [],
    this.stepsDone = 0,
    this.stepsTotal = 0,
    this.firstTryPercent = 0,
    this.minutesThisWeek = 0,
  });

  factory LearnToday.fromJson(Map<String, dynamic> j) {
    final routine = mapOrEmpty(j['routine']);
    final goal = mapOrEmpty(j['goal']);
    final totals = mapOrEmpty(j['totals']);
    return LearnToday(
      goalMinutes: intOf(j['goalMinutes'], 20),
      today: StudyDay.fromJson(mapOrEmpty(j['today'])),
      streak: LearnStreak.fromJson(mapOrEmpty(j['streak'])),
      days: mapList(j['days']).map(StudyDay.fromJson).toList(),
      routine: mapList(routine['items']).map(RoutineEntry.fromJson).toList(),
      routineMinutes: intOf(routine['minutes']),
      review: mapList(j['review']).map(ReviewCard.fromJson).toList(),
      plugins: mapList(j['plugins']).map(PluginSummary.fromJson).toList(),
      goalLabel: str(goal['label']),
      goalSkills: strList(goal['skills']),
      readiness: mapList(goal['readiness']).map(SkillReadiness.fromJson).toList(),
      stepsDone: intOf(totals['stepsDone']),
      stepsTotal: intOf(totals['stepsTotal']),
      firstTryPercent: intOf(totals['firstTryPercent']),
      minutesThisWeek: intOf(totals['minutesThisWeek']),
    );
  }

  final int goalMinutes;
  final StudyDay today;
  final LearnStreak streak;

  /// The last 35 learning days, oldest first, today last.
  final List<StudyDay> days;
  final List<RoutineEntry> routine;
  final int routineMinutes;
  final List<ReviewCard> review;
  final List<PluginSummary> plugins;

  /// "Gravity interview · 28 Dec"; empty without an interview coming.
  final String goalLabel;
  final List<String> goalSkills;
  final List<SkillReadiness> readiness;
  final int stepsDone;
  final int stepsTotal;
  final int firstTryPercent;
  final int minutesThisWeek;

  PluginSummary? plugin(String id) => plugins.where((p) => p.pluginId == id).firstOrNull;
}

/// A read-and-predict question made from a code step's starter and solution.
class PhoneQuestion {
  const PhoneQuestion({required this.kind, required this.prompt, required this.code, required this.choices, required this.answer, this.lang, this.explain = '', this.showsSolution = false});

  factory PhoneQuestion.fromJson(Map<String, dynamic> j) => PhoneQuestion(
    kind: str(j['kind']),
    prompt: str(j['prompt']),
    code: str(j['code']),
    lang: optStr(j['lang']),
    choices: strList(j['choices']),
    answer: intOf(j['answer']),
    explain: str(j['explain']),
    showsSolution: boolOf(j['showsSolution']),
  );

  /// `wrong-line` or `fill-gap`.
  final String kind;
  final String prompt;
  final String code;
  final String? lang;
  final List<String> choices;
  final int answer;

  /// Shown after answering; a wrong-line's fix, so behind the solution gate.
  final String explain;

  /// It shows most of the solution: only behind the gate, or after a pass.
  final bool showsSolution;
}

class PlayStep {
  const PlayStep({
    required this.id,
    required this.key,
    required this.title,
    required this.kind,
    required this.contentHash,
    this.lang,
    this.minutes,
    this.concept,
    this.interview,
    this.task,
    this.hints = const [],
    this.why,
    this.prompt,
    this.keyPoints = const [],
    this.choices = const [],
    this.answer,
    this.starter,
    this.predict = const [],
  });

  factory PlayStep.fromJson(Map<String, dynamic> j) => PlayStep(
    id: str(j['id']),
    key: str(j['key']),
    title: str(j['title']),
    kind: str(j['kind'], 'read'),
    lang: optStr(j['lang']),
    minutes: doubleOrNull(j['minutes'])?.round(),
    concept: optStr(j['concept']),
    interview: optStr(j['interview']),
    task: optStr(j['task']),
    hints: strList(j['hints']),
    why: optStr(j['why']),
    prompt: optStr(j['prompt']),
    keyPoints: strList(j['keyPoints']),
    choices: strList(j['choices']),
    answer: j['answer'] is num ? intOf(j['answer']) : null,
    starter: optStr(j['starter']),
    contentHash: str(j['contentHash']),
    predict: mapList(j['predict']).map(PhoneQuestion.fromJson).toList(),
  );

  final String id;

  /// `lessonId/stepId`.
  final String key;
  final String title;

  /// `read`, `predict`, `code`, `files`, `test-writing`, `explain` or `project`.
  final String kind;
  final String? lang;
  final int? minutes;
  final String? concept;
  final String? interview;
  final String? task;

  /// Plugin hints, weakest first, with code already removed by the API.
  final List<String> hints;
  final String? why;
  final String? prompt;
  final List<String> keyPoints;
  final List<String> choices;
  final int? answer;
  final String? starter;
  final String contentHash;
  final List<PhoneQuestion> predict;

  /// Written in an editor on the desktop; on the phone it is read and predicted.
  bool get needsDesk => const {'code', 'files', 'test-writing', 'project'}.contains(kind);

  /// The wrong-line question, the one that shows no solution.
  PhoneQuestion? get wrongLine => predict.where((q) => q.kind == 'wrong-line').firstOrNull;
  PhoneQuestion? get fillGap => predict.where((q) => q.kind == 'fill-gap').firstOrNull;
}

class PlayLesson {
  const PlayLesson({required this.id, required this.title, this.order = 0, this.minutes, this.interviewWeight = 2, this.project = false, this.concept, this.interview, this.steps = const []});

  factory PlayLesson.fromJson(Map<String, dynamic> j) => PlayLesson(
    id: str(j['id']),
    title: str(j['title']),
    order: intOf(j['order']),
    minutes: doubleOrNull(j['minutes'])?.round(),
    interviewWeight: intOf(j['interviewWeight'], 2),
    project: boolOf(j['project']),
    concept: optStr(j['concept']),
    interview: optStr(j['interview']),
    steps: mapList(j['steps']).map(PlayStep.fromJson).toList(),
  );

  final String id;
  final String title;
  final int order;
  final int? minutes;
  final int interviewWeight;
  final bool project;
  final String? concept;
  final String? interview;
  final List<PlayStep> steps;
}

/// One of a plugin's interview questions, with its model answer.
class InterviewQA {
  const InterviewQA({required this.question, required this.answer, this.group});

  factory InterviewQA.fromJson(Map<String, dynamic> j) => InterviewQA(group: optStr(j['group']), question: str(j['question']), answer: str(j['answer']));

  final String? group;
  final String question;
  final String answer;
}

/// A plugin as the phone reads it (`GET /playgrounds/:id/content`).
class PluginContent {
  const PluginContent({required this.pluginId, required this.version, required this.title, this.summary = '', this.phone = 'read-and-predict', this.lessons = const [], this.questions = const []});

  factory PluginContent.fromJson(Map<String, dynamic> j) => PluginContent(
    pluginId: str(j['pluginId']),
    version: str(j['version']),
    title: str(j['title']),
    summary: str(j['summary']),
    phone: str(j['phone'], 'read-and-predict'),
    lessons: mapList(j['lessons']).map(PlayLesson.fromJson).toList(),
    questions: mapList(j['questions']).map(InterviewQA.fromJson).toList(),
  );

  final String pluginId;
  final String version;
  final String title;
  final String summary;
  final String phone;
  final List<PlayLesson> lessons;
  final List<InterviewQA> questions;

  PlayLesson? lesson(String id) => lessons.where((l) => l.id == id).firstOrNull;

  /// A step by its key (`lessonId/stepId`), with its lesson and 1-based place.
  (PlayLesson, PlayStep, int)? find(String key) {
    for (final lesson in lessons) {
      final i = lesson.steps.indexWhere((s) => s.key == key);
      if (i >= 0) return (lesson, lesson.steps[i], i + 1);
    }
    return null;
  }

  /// The step after [key], across lessons; null after the last one.
  (PlayLesson, PlayStep)? after(String key) {
    var found = false;
    for (final lesson in lessons) {
      for (final step in lesson.steps) {
        if (found) return (lesson, step);
        if (step.key == key) found = true;
      }
    }
    return null;
  }
}

/// The grade of an explain-back answer: a 0-10 score and the same line by
/// line corrections as interview prep's grader.
class ExplainGrade {
  const ExplainGrade({required this.score, required this.feedback});

  /// Reads the grade whether it comes bare or as `{grade: {...}}`, with the
  /// prep grader's field names or the plan's (`lines`, `stronger`).
  factory ExplainGrade.fromJson(Map<String, dynamic> j) {
    final g = asMap(j['grade']) ?? j;
    final raw = doubleOrNull(g['score']) ?? 0;
    final normalized = {
      ...g,
      'corrections': g['corrections'] ?? g['lines'],
      'improvedAnswer': g['improvedAnswer'] ?? g['stronger'] ?? g['strongerAnswer'],
      'feedback': g['feedback'] ?? g['summary'] ?? '',
    };
    return ExplainGrade(score: raw <= 1 && raw > 0 ? raw * 10 : raw, feedback: PrepFeedback.fromJson(normalized));
  }

  /// 0-10.
  final double score;
  final PrepFeedback feedback;
}

/// A step event as the API takes it (`POST /playgrounds/:id/steps/:lesson/:step/events`).
class StepEvent {
  const StepEvent({required this.pluginId, required this.stepKey, required this.type, required this.contentHash, required this.pluginVersion, this.ms = 0, this.attempt});

  factory StepEvent.fromJson(Map<String, dynamic> j) => StepEvent(
    pluginId: str(j['pluginId']),
    stepKey: str(j['stepKey']),
    type: str(j['type'], 'START'),
    contentHash: str(j['contentHash']),
    pluginVersion: str(j['pluginVersion']),
    ms: intOf(j['ms']),
    attempt: asMap(j['attempt']),
  );

  final String pluginId;

  /// `lessonId/stepId`.
  final String stepKey;

  /// `START`, `HINT`, `SOLUTION` or `PASS` (the phone never runs checks).
  final String type;
  final String contentHash;
  final String pluginVersion;
  final int ms;

  /// With PASS: `{failedRuns, hints, solution}`, for spaced review.
  final Map<String, dynamic>? attempt;

  Map<String, dynamic> toJson() => {'pluginId': pluginId, 'stepKey': stepKey, 'type': type, 'contentHash': contentHash, 'pluginVersion': pluginVersion, 'ms': ms, 'attempt': ?attempt};

  /// The request body.
  Map<String, dynamic> get body => {'type': type, if (ms > 0) 'ms': ms, 'contentHash': contentHash, 'pluginVersion': pluginVersion, 'attempt': ?attempt};
}
