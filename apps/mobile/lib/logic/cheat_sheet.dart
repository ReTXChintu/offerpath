import '../models/interview_prep.dart';

/// The cheat sheet: what to read just before the call, taken only from what
/// the prep holds. The same content and order as the desktop's Cheat sheet
/// tab (`packages/learn` `InterviewWorkspace.tsx`, `CheatSheet`). Pure.

/// The most focus areas and best answers, as on the desktop.
const cheatSheetFocusAreas = 6;
const cheatSheetBestAnswers = 6;

/// An answer counts among the best from this score (out of 10).
const bestAnswerFrom = 7.0;

/// One of the user's best answers. [stronger] says whose words [text] is:
/// the improved version the grader wrote from their answer, or their own.
class BestAnswer {
  const BestAnswer({required this.question, required this.score, required this.text, required this.stronger});

  final String question;
  final double score;
  final String text;
  final bool stronger;
}

class CheatSheet {
  const CheatSheet({this.summary, this.focus = const [], this.youHave, this.whyJoin, this.checkBefore, this.lines = const [], this.best = const [], this.ask = const []});

  /// Key points: what to expect, the topics by priority, what the CV shows.
  final String? summary;
  final List<PrepFocusArea> focus;
  final String? youHave;

  /// Why this company, and what to check before.
  final String? whyJoin;
  final String? checkBefore;

  /// The line to say for each topic: (topic, line).
  final List<(String, String)> lines;
  final List<BestAnswer> best;

  /// Questions to ask them.
  final List<String> ask;

  bool get hasKeyPoints => summary != null || focus.isNotEmpty || youHave != null;
  bool get hasCompany => whyJoin != null || checkBefore != null;
}

String? _text(String? s) => s == null || s.trim().isEmpty ? null : s.trim();

/// The answers scored 7 or more, best first; equal scores keep their order.
List<BestAnswer> bestAnswers(Prep prep, {int limit = cheatSheetBestAnswers}) {
  final good = [
    for (final (i, q) in prep.questions.indexed)
      if (q.score != null && q.score! >= bestAnswerFrom)
        if ((_text(q.feedback?.improvedAnswer) ?? _text(q.answer)) case final text?)
          (i, BestAnswer(question: q.question, score: q.score!, text: text, stronger: _text(q.feedback?.improvedAnswer) != null)),
  ]..sort((a, b) => a.$2.score == b.$2.score ? a.$1.compareTo(b.$1) : b.$2.score.compareTo(a.$2.score));
  return [for (final (_, a) in good.take(limit)) a];
}

CheatSheet buildCheatSheet(Prep prep) {
  final focus = (prep.plan?.focusAreas ?? const <PrepFocusArea>[]).indexed.toList()
    ..sort((a, b) => a.$2.priority == b.$2.priority ? a.$1.compareTo(b.$1) : a.$2.priority.compareTo(b.$2.priority));
  final brief = prep.companyBrief;
  return CheatSheet(
    summary: _text(prep.plan?.summary),
    focus: [for (final (_, f) in focus.take(cheatSheetFocusAreas)) f],
    youHave: _text(prep.fit?.skillsMatched),
    whyJoin: _text(brief?.whyJoin),
    checkBefore: _text(brief?.checkBefore),
    lines: [
      for (final l in prep.lessons)
        if ((_text(l.content?.yourAngle) ?? _text(l.content?.inTheInterview)) case final line?) (l.topic, line),
    ],
    best: bestAnswers(prep),
    ask: [for (final q in brief?.questionsToAsk ?? const <String>[]) ?_text(q)],
  );
}
