/// Interview prep: a real interview the user is preparing for, with the
/// plan and practice questions AI wrote for it. Mirrors the API's `PrepView`
/// (`apps/api/src/modules/interview-prep`). AI runs on the user's laptop
/// (Claude), or on their own OpenAI key when the laptop is offline.
library;

import '../services/api_client.dart';
import 'json.dart';
import 'mock_interview.dart';

/// What the phone shows when a prep AI call can't run anywhere: the laptop
/// is offline and no OpenAI key is saved (a 503 `ai-unavailable`).
const prepAiOfflineMessage = "Your laptop is offline and no OpenAI key is saved: AI answers come back when it's on.";

/// The sentence for a failed prep call.
String prepErrorMessage(Object? error) {
  if (error is ApiException) {
    if (isPrepAiUnavailable(error)) return prepAiOfflineMessage;
    return error.message;
  }
  return "Couldn't reach the Offerpath server. Check your connection.";
}

/// Whether [error] only means no AI could run (laptop off, no OpenAI key).
bool isPrepAiUnavailable(Object? error) => error is ApiException && (error.status == 503 || error.kind == 'ai-unavailable');

enum PrepStatus { generating, ready, failed }

PrepStatus _status(dynamic v) => switch (str(v).toUpperCase()) {
      'READY' => PrepStatus.ready,
      'FAILED' => PrepStatus.failed,
      _ => PrepStatus.generating,
    };

/// Where prep AI runs (or ran): Claude on the laptop, or the user's OpenAI key.
enum PrepAiSource { desktop, openai }

PrepAiSource? prepAiSourceOf(dynamic v) => switch (v) {
      'desktop' => PrepAiSource.desktop,
      'openai' => PrepAiSource.openai,
      _ => null,
    };

/// Said on the create screen before submitting: where the AI will run.
String prepAiSourceLine(PrepAiSource? source) => switch (source) {
      PrepAiSource.desktop => 'AI runs on Claude on your laptop, which is online now.',
      PrepAiSource.openai => 'Your laptop is offline, so AI runs on your OpenAI key.',
      null => 'Your laptop is offline and no OpenAI key is saved: it will start when your laptop comes online.',
    };

class PrepFocusArea {
  const PrepFocusArea({required this.topic, required this.why, required this.priority});

  factory PrepFocusArea.fromJson(Map<String, dynamic> j) => PrepFocusArea(topic: str(j['topic']), why: str(j['why']), priority: intOf(j['priority'], 2));

  final String topic;
  final String why;

  /// 1 = highest.
  final int priority;
}

class PrepScheduleDay {
  const PrepScheduleDay({required this.day, required this.focus});

  factory PrepScheduleDay.fromJson(Map<String, dynamic> j) => PrepScheduleDay(day: intOf(j['day'], 1), focus: str(j['focus']));

  final int day;
  final String focus;
}

class PrepPlan {
  const PrepPlan({required this.summary, required this.focusAreas, required this.schedule});

  factory PrepPlan.fromJson(Map<String, dynamic> j) => PrepPlan(
        summary: str(j['summary']),
        focusAreas: mapList(j['focusAreas']).map(PrepFocusArea.fromJson).toList()..sort((a, b) => a.priority.compareTo(b.priority)),
        schedule: mapList(j['schedule']).map(PrepScheduleDay.fromJson).toList()..sort((a, b) => a.day.compareTo(b.day)),
      );

  final String summary;
  final List<PrepFocusArea> focusAreas;
  final List<PrepScheduleDay> schedule;
}

/// The grade of a practice answer.
class PrepFeedback {
  const PrepFeedback({required this.covered, required this.missed, required this.feedback, this.mistakes = const [], this.corrections = const [], this.improvedAnswer});

  factory PrepFeedback.fromJson(Map<String, dynamic> j) => PrepFeedback(
        covered: strList(j['covered']),
        missed: strList(j['missed']),
        mistakes: strList(j['mistakes']),
        corrections: [for (final c in mapList(j['corrections'])) (str(c['quote']), str(c['problem']), str(c['better']))],
        improvedAnswer: optStr(j['improvedAnswer']),
        feedback: str(j['feedback']),
      );

  /// Line by line: (their words, what is wrong, what to say instead).
  final List<(String, String, String)> corrections;

  /// Their answer rewritten with every fix, about 45 seconds spoken.
  final String? improvedAnswer;

  final List<String> covered;
  final List<String> missed;

  /// Wrong facts and contradictions in the answer, with the correct fact.
  final List<String> mistakes;
  final String feedback;
}

class PrepQuestion {
  const PrepQuestion({
    required this.id,
    required this.order,
    required this.kind,
    required this.topic,
    required this.question,
    required this.difficulty,
    this.keyPoints,
    this.answer,
    this.score,
    this.feedback,
    this.answeredAt,
    this.lessonId,
  });

  factory PrepQuestion.fromJson(Map<String, dynamic> j) => PrepQuestion(
        id: str(j['id']),
        order: intOf(j['order']),
        lessonId: optStr(j['lessonId']),
        kind: str(j['kind'], 'TECHNICAL'),
        topic: str(j['topic']),
        question: str(j['question']),
        difficulty: intOf(j['difficulty'], 3),
        keyPoints: j['keyPoints'] is List ? strList(j['keyPoints']) : null,
        answer: optStr(j['answer']),
        score: doubleOrNull(j['score']),
        feedback: asMap(j['feedback']) == null ? null : PrepFeedback.fromJson(asMap(j['feedback'])!),
        answeredAt: dateOf(j['answeredAt']),
      );

  final String id;
  final int order;

  /// TECHNICAL | SYSTEM_DESIGN | CODING | DSA | BEHAVIORAL | COMPANY
  final String kind;
  final String topic;
  final String question;

  /// 1-5.
  final int difficulty;

  /// What a strong answer covers; null until the question has been answered.
  final List<String>? keyPoints;
  final String? answer;

  /// 0-10; null while unanswered.
  final double? score;
  final PrepFeedback? feedback;
  final DateTime? answeredAt;

  /// The lesson whose practice section it is in; null for HR and the mixed round.
  final String? lessonId;

  bool get isAnswered => score != null;
}

class PrepProgress {
  const PrepProgress({required this.answered, required this.total, this.averageScore});

  factory PrepProgress.fromJson(Map<String, dynamic> j) => PrepProgress(answered: intOf(j['answered']), total: intOf(j['total']), averageScore: doubleOrNull(j['averageScore']));

  final int answered;
  final int total;

  /// 0-10; null until something is answered.
  final double? averageScore;
}

/// Where a prep's CV came from.
enum PrepResumeSource { upload, profile, pasted }

PrepResumeSource prepResumeSourceOf(dynamic v) => switch (str(v).toLowerCase()) {
      'upload' => PrepResumeSource.upload,
      'profile' => PrepResumeSource.profile,
      _ => PrepResumeSource.pasted,
    };

String prepResumeSourceLabel(PrepResumeSource source) => switch (source) {
      PrepResumeSource.upload => 'Uploaded file',
      PrepResumeSource.profile => 'Offerpath profile',
      PrepResumeSource.pasted => 'Pasted text',
    };

/// The CV the prep and its mock interviews read.
class PrepResume {
  const PrepResume({required this.source, required this.text, this.fileName, int? chars}) : chars = chars ?? text.length;

  factory PrepResume.fromJson(Map<String, dynamic> j) {
    final text = str(j['text']);
    return PrepResume(source: prepResumeSourceOf(j['source']), text: text, fileName: optStr(j['fileName']), chars: intOf(j['chars'], text.length));
  }

  final PrepResumeSource source;
  final String text;
  final String? fileName;
  final int chars;

  /// The body `resume` field of a create or update.
  Map<String, dynamic> toJson() => {'text': text, 'source': source.name, 'fileName': fileName};

  /// Whether [other] says the same thing (an edit changes the plan when not).
  bool sameAs(PrepResume? other) => other != null && other.source == source && other.text.trim() == text.trim() && (other.fileName ?? '') == (fileName ?? '');
}

/// How much the user's work or domain overlaps the job's.
enum FitLevel { strong, partial, none, unknown }

FitLevel _fitLevel(Object? v) => switch (v) {
      'STRONG' => FitLevel.strong,
      'PARTIAL' => FitLevel.partial,
      'NONE' => FitLevel.none,
      _ => FitLevel.unknown,
    };

class FitOverlap {
  const FitOverlap({required this.level, required this.text});

  factory FitOverlap.fromJson(Map<String, dynamic> j) => FitOverlap(level: _fitLevel(j['level']), text: str(j['text']));

  final FitLevel level;
  final String text;
}

/// How the user fits the job, from its description and their CV; each part under 100 words.
class PrepFit {
  const PrepFit({
    required this.skillsRequired,
    required this.skillsMatched,
    required this.skillsMissing,
    required this.workOverlap,
    required this.domainOverlap,
    required this.areasToStudy,
  });

  factory PrepFit.fromJson(Map<String, dynamic> j) => PrepFit(
        skillsRequired: str(j['skillsRequired']),
        skillsMatched: str(j['skillsMatched']),
        skillsMissing: str(j['skillsMissing']),
        workOverlap: FitOverlap.fromJson(mapOrEmpty(j['workOverlap'])),
        domainOverlap: FitOverlap.fromJson(mapOrEmpty(j['domainOverlap'])),
        areasToStudy: str(j['areasToStudy']),
      );

  final String skillsRequired;
  final String skillsMatched;
  final String skillsMissing;
  final FitOverlap workOverlap;
  final FitOverlap domainOverlap;
  final String areasToStudy;
}

/// One lesson of "Learn first": a skill from the job, taught before the questions.
class PrepLesson {
  const PrepLesson({
    required this.id,
    required this.order,
    required this.topic,
    required this.why,
    required this.covers,
    required this.familiarity,
    required this.status,
    this.error,
    this.content,
    this.learnedAt,
    this.questionsStatus,
    this.questionsError,
    this.technologies = const [],
    this.area,
  });

  factory PrepLesson.fromJson(Map<String, dynamic> j) => PrepLesson(
        id: str(j['id']),
        order: intOf(j['order']),
        topic: str(j['topic']),
        why: str(j['why']),
        covers: str(j['covers']),
        familiarity: str(j['familiarity']),
        status: str(j['status']),
        error: optStr(j['error']),
        content: asMap(j['content']) == null ? null : PrepLessonContent.fromJson(asMap(j['content'])!),
        learnedAt: dateOf(j['learnedAt']),
        questionsStatus: optStr(j['questionsStatus']),
        questionsError: optStr(j['questionsError']),
        technologies: [for (final t in mapList(j['technologies'])) (str(t['id']), str(t['name']))],
        area: optStr(j['area']),
      );

  final String id;
  final int order;
  final String topic;
  final String why;
  final String covers;

  /// NEW (the CV doesn't show it) or REFRESH.
  final String familiarity;

  /// PENDING (not written yet), WRITING, READY or FAILED.
  final String status;
  final String? error;
  final PrepLessonContent? content;
  final DateTime? learnedAt;

  /// Its practice section: null (none yet), WRITING, READY or FAILED.
  final String? questionsStatus;
  final String? questionsError;

  bool get questionsWriting => questionsStatus == 'WRITING';

  /// Technologies in Learn this lesson is about (id, name), for "Read in depth".
  final List<(String, String)> technologies;

  /// The area it is grouped under ("Databases", "APIs"...); null for older lists.
  final String? area;
  bool get isNew => familiarity != 'REFRESH';
  bool get isWriting => status == 'WRITING';
  bool get learned => learnedAt != null;
}

class PrepLessonContent {
  const PrepLessonContent({
    required this.summary,
    required this.whyItMatters,
    required this.keyIdeas,
    required this.exampleTitle,
    required this.exampleExplanation,
    required this.exampleCode,
    required this.inTheInterview,
    required this.yourAngle,
    required this.pitfalls,
    required this.checkYourself,
    required this.learnMore,
  });

  factory PrepLessonContent.fromJson(Map<String, dynamic> j) {
    final example = mapOrEmpty(j['example']);
    return PrepLessonContent(
      summary: str(j['summary']),
      whyItMatters: str(j['whyItMatters']),
      keyIdeas: [for (final k in mapList(j['keyIdeas'])) (str(k['title']), str(k['explanation']))],
      exampleTitle: str(example['title']),
      exampleExplanation: str(example['explanation']),
      exampleCode: str(example['code']),
      inTheInterview: str(j['inTheInterview']),
      yourAngle: str(j['yourAngle']),
      pitfalls: strList(j['pitfalls']),
      checkYourself: [for (final c in mapList(j['checkYourself'])) (str(c['question']), str(c['answer']))],
      learnMore: strList(j['learnMore']),
    );
  }

  final String summary;
  final String whyItMatters;
  final List<(String, String)> keyIdeas;
  final String exampleTitle;
  final String exampleExplanation;
  final String exampleCode;
  final String inTheInterview;
  final String yourAngle;
  final List<String> pitfalls;
  final List<(String, String)> checkYourself;
  final List<String> learnMore;
}

/// A short brief on the company (written without web search).
class CompanyBrief {
  const CompanyBrief({
    required this.known,
    required this.overview,
    required this.productsAndClients,
    required this.sizeAndStage,
    required this.techAndWork,
    required this.whyJoin,
    required this.checkBefore,
    required this.questionsToAsk,
  });

  factory CompanyBrief.fromJson(Map<String, dynamic> j) => CompanyBrief(
        known: str(j['known']),
        overview: str(j['overview']),
        productsAndClients: str(j['productsAndClients']),
        sizeAndStage: str(j['sizeAndStage']),
        techAndWork: str(j['techAndWork']),
        whyJoin: str(j['whyJoin']),
        checkBefore: str(j['checkBefore']),
        questionsToAsk: strList(j['questionsToAsk']),
      );

  /// WELL_KNOWN, SOME or LITTLE.
  final String known;
  final String overview;
  final String productsAndClients;
  final String sizeAndStage;
  final String techAndWork;
  final String whyJoin;
  final String checkBefore;
  final List<String> questionsToAsk;

  String get knownLabel => switch (known) {
        'WELL_KNOWN' => 'Well known',
        'SOME' => 'Partly known: check the details',
        _ => 'Little known: from the posting only',
      };
}

/// One interview being prepared for.
class Prep {
  const Prep({
    required this.id,
    required this.company,
    required this.role,
    required this.jobDescription,
    required this.technologies,
    required this.scheduledAt,
    required this.status,
    required this.error,
    required this.generatedBy,
    required this.plan,
    required this.questions,
    required this.progress,
    required this.createdAt,
    this.includeDsa = false,
    this.resume,
    this.mockInterviews = const [],
    this.fit,
    this.jdSource,
    this.companyBrief,
    this.lessons = const [],
  });

  factory Prep.fromJson(Map<String, dynamic> j) => Prep(
        id: str(j['id']),
        company: optStr(j['company']),
        role: optStr(j['role']),
        jobDescription: optStr(j['jobDescription']),
        technologies: strList(j['technologies']),
        scheduledAt: dateOf(j['scheduledAt']) ?? epoch,
        status: _status(j['status']),
        error: optStr(j['error']),
        generatedBy: prepAiSourceOf(j['generatedBy']),
        plan: asMap(j['plan']) == null ? null : PrepPlan.fromJson(asMap(j['plan'])!),
        questions: mapList(j['questions']).map(PrepQuestion.fromJson).toList()..sort((a, b) => a.order.compareTo(b.order)),
        progress: PrepProgress.fromJson(mapOrEmpty(j['progress'])),
        createdAt: dateOf(j['createdAt']),
        includeDsa: boolOf(j['includeDsa']),
        resume: asMap(j['resume']) == null || str(asMap(j['resume'])!['text']).trim().isEmpty ? null : PrepResume.fromJson(asMap(j['resume'])!),
        mockInterviews: mapList(j['mockInterviews']).map(MockInterviewSummary.fromJson).toList()..sort((a, b) => b.startedAt.compareTo(a.startedAt)),
        fit: asMap(j['fit']) == null ? null : PrepFit.fromJson(asMap(j['fit'])!),
        jdSource: optStr(j['jdSource']),
        companyBrief: asMap(j['companyBrief']) == null ? null : CompanyBrief.fromJson(asMap(j['companyBrief'])!),
        lessons: mapList(j['lessons']).map(PrepLesson.fromJson).toList()..sort((a, b) => a.order.compareTo(b.order)),
      );

  final String id;
  final String? company;
  final String? role;
  final String? jobDescription;
  final List<String> technologies;

  /// When the interview is (UTC from the server; show it with `toLocal()`).
  final DateTime scheduledAt;
  final PrepStatus status;
  final String? error;
  final PrepAiSource? generatedBy;
  final PrepPlan? plan;
  final List<PrepQuestion> questions;
  final PrepProgress progress;
  final DateTime? createdAt;

  /// DSA questions in the prep, DSA problems in its mock interviews.
  final bool includeDsa;
  final PrepResume? resume;

  /// Newest first.
  final List<MockInterviewSummary> mockInterviews;

  /// How the user fits the job; null until written, or without a job description.
  final PrepFit? fit;

  /// "application" or "email" when the job description came with a recorded interview.
  final String? jdSource;

  /// A short brief on the company; null until written.
  final CompanyBrief? companyBrief;

  /// "Learn first", in learning order; empty until listed.
  final List<PrepLesson> lessons;

  /// The mock interview still going, if any.
  MockInterviewSummary? get activeMockInterview => mockInterviews.where((m) => m.isInProgress).firstOrNull;

  bool get isGenerating => status == PrepStatus.generating;
  bool get isReady => status == PrepStatus.ready;
  bool get isFailed => status == PrepStatus.failed;

  /// "Backend developer at Acme", "Acme", or the technologies.
  String get title {
    if (role != null && company != null) return '$role at $company';
    if (role != null) return role!;
    if (company != null) return company!;
    if (technologies.isNotEmpty) return technologies.take(3).join(', ');
    return 'Interview';
  }

  /// The questions grouped by kind, in [prepKindOrder].
  /// The practice questions in sections: introduction and HR, then one per
  /// "Learn first" lesson in learning order, then the mixed round. Each is
  /// (title, its lesson or null, its questions); lessons show even when empty.
  List<(String, PrepLesson?, List<PrepQuestion>)> get questionSections {
    final ids = {for (final l in lessons) l.id};
    bool inLesson(PrepQuestion q) => q.lessonId != null && ids.contains(q.lessonId);
    int byOrder(PrepQuestion a, PrepQuestion b) => a.order.compareTo(b.order);
    final hr = questions.where((q) => q.kind == 'HR' && !inLesson(q)).toList()..sort(byOrder);
    final mixed = questions.where((q) => q.kind != 'HR' && !inLesson(q)).toList()..sort(byOrder);
    return [
      if (hr.isNotEmpty) (prepKindLabel('HR'), null, hr),
      for (final (i, lesson) in lessons.indexed) ('${i + 1}. ${lesson.topic}', lesson, questions.where((q) => q.lessonId == lesson.id).toList()..sort(byOrder)),
      if (mixed.isNotEmpty) ('Mixed round', null, mixed),
    ];
  }

  List<(String, List<PrepQuestion>)> get questionsByKind {
    final groups = <String, List<PrepQuestion>>{};
    for (final q in questions) {
      groups.putIfAbsent(q.kind, () => []).add(q);
    }
    final kinds = groups.keys.toList()..sort((a, b) => _kindRank(a).compareTo(_kindRank(b)));
    return [for (final k in kinds) (k, groups[k]!)];
  }

  Prep withQuestion(PrepQuestion updated) {
    final questions = [for (final q in this.questions) q.id == updated.id ? updated : q];
    final scored = questions.where((q) => q.score != null).toList();
    final average = scored.isEmpty ? null : (scored.fold<double>(0, (s, q) => s + q.score!) / scored.length * 10).round() / 10;
    return Prep(
      id: id,
      company: company,
      role: role,
      jobDescription: jobDescription,
      technologies: technologies,
      scheduledAt: scheduledAt,
      status: status,
      error: error,
      generatedBy: generatedBy,
      plan: plan,
      questions: questions,
      progress: PrepProgress(answered: scored.length, total: questions.length, averageScore: average),
      createdAt: createdAt,
      includeDsa: includeDsa,
      resume: resume,
      mockInterviews: mockInterviews,
      fit: fit,
      jdSource: jdSource,
      companyBrief: companyBrief,
      lessons: lessons,
    );
  }
}

const prepKindOrder = ['HR', 'TECHNICAL', 'CODING', 'DSA', 'SYSTEM_DESIGN', 'BEHAVIORAL', 'COMPANY'];

int _kindRank(String kind) {
  final i = prepKindOrder.indexOf(kind);
  return i < 0 ? prepKindOrder.length : i;
}

String prepKindLabel(String kind) => switch (kind) {
      'TECHNICAL' => 'Technical',
      'SYSTEM_DESIGN' => 'System design',
      'CODING' => 'Coding',
      'DSA' => 'DSA',
      'BEHAVIORAL' => 'Behavioural',
      'COMPANY' => 'About the company',
      'HR' => 'Introduction and HR',
      _ => kind.isEmpty ? 'Other' : kind[0] + kind.substring(1).toLowerCase().replaceAll('_', ' '),
    };

String prepStatusLabel(PrepStatus status) => switch (status) {
      PrepStatus.generating => 'Preparing',
      PrepStatus.ready => 'Ready',
      PrepStatus.failed => 'Failed',
    };

/// How long until [at]: "in 3 days", "tomorrow", "in 5 h", "in 20 min",
/// "now", "2 days ago".
String prepCountdown(DateTime at, {DateTime? now}) {
  final current = now ?? DateTime.now();
  final diff = at.difference(current);
  if (diff.isNegative) {
    final ago = -diff.inMinutes;
    if (ago < 60) return 'now';
    if (ago < 24 * 60) return '${ago ~/ 60} h ago';
    final days = ago ~/ (24 * 60);
    return days == 1 ? 'yesterday' : '$days days ago';
  }
  if (diff.inMinutes < 1) return 'now';
  if (diff.inMinutes < 60) return 'in ${diff.inMinutes} min';
  if (diff.inHours < 12) return 'in ${diff.inHours} h';
  final localAt = at.toLocal(), localNow = current.toLocal();
  final days = DateTime(localAt.year, localAt.month, localAt.day).difference(DateTime(localNow.year, localNow.month, localNow.day)).inDays;
  if (days <= 0) return 'in ${diff.inHours} h';
  if (days == 1) return 'tomorrow';
  return 'in $days days';
}

/// Preps whose interview is from three hours ago up to [days] ahead,
/// soonest first (Today's card).
List<Prep> upcomingPreps(Iterable<Prep> preps, {DateTime? now, int days = 14}) {
  final current = now ?? DateTime.now();
  final from = current.subtract(const Duration(hours: 3));
  final until = current.add(Duration(days: days));
  return preps.where((p) => !p.scheduledAt.isBefore(from) && !p.scheduledAt.isAfter(until)).toList()..sort((a, b) => a.scheduledAt.compareTo(b.scheduledAt));
}

/// [local] as an ISO date-time with its UTC offset, which is what the API
/// takes: `2026-11-03T10:30:00+05:30`.
String isoWithOffset(DateTime local) {
  final at = local.isUtc ? local.toLocal() : local;
  final offset = at.timeZoneOffset;
  String two(int n) => n.toString().padLeft(2, '0');
  final sign = offset.isNegative ? '-' : '+';
  final abs = offset.abs();
  return '${at.year.toString().padLeft(4, '0')}-${two(at.month)}-${two(at.day)}'
      'T${two(at.hour)}:${two(at.minute)}:${two(at.second)}'
      '$sign${two(abs.inHours)}:${two(abs.inMinutes % 60)}';
}

/// The create form's fields, checked the way the API checks them. Returns
/// field name -> message; empty means it can be sent.
Map<String, String> validatePrepForm({
  required String company,
  required String role,
  required String jobDescription,
  required List<String> technologies,
  required DateTime? date,
  required int? minutesOfDay,
  DateTime? now,
}) {
  final errors = <String, String>{};
  if (company.trim().length > 120) errors['company'] = 'Keep the company under 120 characters.';
  if (role.trim().length > 120) errors['role'] = 'Keep the role under 120 characters.';
  if (jobDescription.trim().length > 20000) errors['jobDescription'] = 'The job description is too long (20,000 characters at most).';
  if (jobDescription.trim().isEmpty && technologies.isEmpty) errors['jobDescription'] = 'Add the job description, or the technologies to prepare.';
  if (technologies.length > 20) errors['technologies'] = 'Up to 20 technologies.';
  if (technologies.any((t) => t.length > 60)) errors['technologies'] = 'Keep each technology under 60 characters.';
  if (date == null) errors['date'] = 'Pick the interview date.';
  if (minutesOfDay == null) errors['time'] = 'Pick the interview time.';
  if (date != null && minutesOfDay != null) {
    final at = DateTime(date.year, date.month, date.day, minutesOfDay ~/ 60, minutesOfDay % 60);
    if (at.isBefore(now ?? DateTime.now())) errors['time'] = 'That time has already passed.';
  }
  return errors;
}

/// Splits what was typed into the technologies box ("React, Node; SQL")
/// into separate, trimmed, de-duplicated entries not already in [existing].
List<String> splitTechnologies(String text, {List<String> existing = const []}) {
  final seen = existing.map((e) => e.toLowerCase()).toSet();
  final out = <String>[];
  for (final part in text.split(RegExp(r'[,;\n]'))) {
    final t = part.trim();
    if (t.isEmpty || !seen.add(t.toLowerCase())) continue;
    out.add(t);
  }
  return out;
}

/// How ready the user is for a prep's interview, 0-100: the share of its
/// questions answered times their average score, as the desktop's side
/// menu shows it (`prepReadiness` in `packages/learn`). Null with no questions.
int? prepReadiness(Prep prep) {
  final p = prep.progress;
  if (p.total <= 0) return null;
  final share = (p.answered / p.total).clamp(0.0, 1.0);
  final quality = p.averageScore == null ? 1.0 : p.averageScore!.clamp(0.0, 10.0) / 10;
  return (share * quality * 100).round();
}

/// The answered questions scoring below 7 (Almost or Missed), weakest first.
List<PrepQuestion> weakAnswers(Prep prep) {
  final list = prep.questions.where((q) => q.score != null && q.score! < 7).toList();
  list.sort((a, b) => a.score!.compareTo(b.score!));
  return list;
}
