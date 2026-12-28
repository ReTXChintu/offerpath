import 'json.dart';

/// Reviews of practice calls and practice rooms on the phone
/// (docs/practice-call.md, docs/practice-room.md). Read only, and only once
/// the call or room has ended: capture stays on the desktop and in the
/// room, and nothing about a question shows here while one is running.
enum PracticeKind { call, room }

class PracticeSummary {
  const PracticeSummary({required this.id, required this.kind, required this.title, required this.ended, this.startedAt, this.questions = 0, this.answered = 0, this.averageScore, this.guestName});

  factory PracticeSummary.fromJson(Map<String, dynamic> j, PracticeKind kind) => PracticeSummary(
        id: str(j['id']),
        kind: kind,
        title: str(j['title'], kind == PracticeKind.call ? 'Practice call' : 'Practice room'),
        ended: str(j['status']) == 'ENDED' || j['endedAt'] != null,
        startedAt: (dateOf(j['startedAt']) ?? dateOf(j['createdAt']))?.toLocal(),
        questions: intOf(j['questions'] ?? j['exchanges']),
        answered: intOf(j['answered'] ?? j['exchanges']),
        averageScore: doubleOrNull(j['averageScore']),
        guestName: optStr(j['guestName']),
      );

  final String id;
  final PracticeKind kind;
  final String title;

  /// Only an ended call or room has a review to read.
  final bool ended;
  final DateTime? startedAt;
  final int questions;
  final int answered;
  final double? averageScore;
  final String? guestName;
}

class PracticeCorrection {
  const PracticeCorrection({required this.quote, required this.problem, required this.better});

  factory PracticeCorrection.fromJson(Map<String, dynamic> j) => PracticeCorrection(quote: str(j['quote']), problem: str(j['problem']), better: str(j['better']));

  final String quote;
  final String problem;
  final String better;
}

class PracticeExchange {
  const PracticeExchange({required this.id, required this.question, required this.answer, this.score, this.topic, this.corrections = const [], this.covered = const [], this.missed = const [], this.feedback, this.improvedAnswer});

  factory PracticeExchange.fromJson(Map<String, dynamic> j) {
    final fb = asMap(j['feedback']);
    return PracticeExchange(
      id: str(j['id']),
      question: str(j['question']),
      answer: str(j['answer']),
      score: doubleOrNull(j['score']),
      topic: optStr(j['topic']),
      corrections: mapList(j['corrections']).map(PracticeCorrection.fromJson).toList(),
      covered: strList(fb?['covered'] ?? j['covered']),
      missed: strList(fb?['missed'] ?? j['missed']),
      feedback: optStr(fb?['feedback'] ?? j['feedback']),
      improvedAnswer: optStr(j['improvedAnswer']),
    );
  }

  final String id;
  final String question;

  /// The user's own words; empty when they didn't answer.
  final String answer;
  final double? score;
  final String? topic;
  final List<PracticeCorrection> corrections;
  final List<String> covered;
  final List<String> missed;
  final String? feedback;
  final String? improvedAnswer;
}

class PracticeReview {
  const PracticeReview({required this.id, required this.kind, required this.title, required this.ended, this.exchanges = const []});

  factory PracticeReview.fromJson(Map<String, dynamic> j, PracticeKind kind) => PracticeReview(
        id: str(j['id']),
        kind: kind,
        title: str(j['title'], kind == PracticeKind.call ? 'Practice call' : 'Practice room'),
        ended: str(j['status']) == 'ENDED' || j['endedAt'] != null,
        exchanges: mapList(j['exchanges']).map(PracticeExchange.fromJson).toList(),
      );

  final String id;
  final PracticeKind kind;
  final String title;
  final bool ended;
  final List<PracticeExchange> exchanges;
}

/// Every way the user practised, in one list (the Interviews tab's Past
/// practice): mock interviews, live practice, practice calls and rooms.
enum PastKind { mock, live, call, room }

class PastPractice {
  const PastPractice({required this.kind, required this.id, required this.title, required this.at, this.score10, this.detail = ''});

  final PastKind kind;
  final String id;
  final String title;
  final DateTime at;

  /// 0-10 when graded.
  final double? score10;
  final String detail;

  String get kindLabel => switch (kind) {
        PastKind.mock => 'Mock interview',
        PastKind.live => 'Live practice',
        PastKind.call => 'Practice call',
        PastKind.room => 'Practice room',
      };
}

/// Merges the lists, newest first. Calls and rooms appear only once ended:
/// their review is read after the call, never during it.
List<PastPractice> mergePastPractice({
  Iterable<PastPractice> mocks = const [],
  Iterable<PastPractice> live = const [],
  Iterable<PracticeSummary> calls = const [],
  Iterable<PracticeSummary> rooms = const [],
}) {
  PastPractice fromSummary(PracticeSummary s) => PastPractice(
        kind: s.kind == PracticeKind.call ? PastKind.call : PastKind.room,
        id: s.id,
        title: s.title,
        at: s.startedAt ?? epoch,
        score10: s.averageScore,
        detail: [
          if (s.guestName != null) 'with ${s.guestName}',
          '${s.answered} ${s.answered == 1 ? 'answer' : 'answers'}',
        ].join(' · '),
      );
  final list = [
    ...mocks,
    ...live,
    for (final s in [...calls, ...rooms])
      if (s.ended) fromSummary(s),
  ];
  list.sort((a, b) => b.at.compareTo(a.at));
  return list;
}
