import 'package:flutter/material.dart';

import '../../logic/review.dart';
import '../../models/playgrounds.dart';
import '../../models/practice_review.dart';
import '../../models/review_queue.dart';
import '../../services/api_client.dart';
import '../../services/learn_api.dart';
import '../../state/learn_home_controller.dart';
import '../../theme/theme.dart';
import '../../widgets/common.dart';
import '../../widgets/op.dart';
import '../interviews_screen.dart';
import '../mock_interview_page.dart';
import '../prep_detail_page.dart';
import '../prep_practice_page.dart';
import '../simple_markdown.dart';
import '../ui.dart';
import 'answer_recorder.dart';
import 'explain_back_page.dart';
import 'learn_home_page.dart';
import 'play_widgets.dart';
import 'tutor_policy.dart';

/// The one Review queue (docs/learn.md "The Review queue"): every mistake
/// from lessons, prep answers, mock interviews, practice, explain it back
/// and the old Recall cards. What is due by source, what comes back later,
/// and the cards one at a time.
class ReviewPage extends StatefulWidget {
  const ReviewPage({required this.controller, this.recorder, super.key});

  final LearnHomeController controller;
  final AnswerRecorder? recorder;

  @override
  State<ReviewPage> createState() => _ReviewPageState();
}

class _ReviewPageState extends State<ReviewPage> {
  LearnHomeController get c => widget.controller;

  /// Null shows every source.
  ReviewSource? _filter;

  Future<void> _start(List<ShownReview> cards) async {
    await pushLearn<void>(context, (_) => ReviewSessionPage(controller: c, cards: cards, recorder: widget.recorder));
    await c.refresh();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: c,
      builder: (context, _) {
        if (c.review == null) {
          if (c.reviewError != null && !c.loading) return LearnErrorView(title: "Couldn't load your reviews", error: c.reviewError, onRetry: c.refresh);
          return const Center(child: CircularProgressIndicator());
        }
        final now = DateTime.now();
        final due = c.dueReviews(now);
        final later = c.laterReviews(now);
        final counts = countBySource(due);
        final filter = counts.containsKey(_filter) ? _filter : null;
        final shown = filter == null ? due : due.where((r) => r.view.source == filter).toList();
        final unreadable = c.unreadableReviews(now);
        final text = Theme.of(context).textTheme;
        return RefreshIndicator(
          onRefresh: c.refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
            children: [
              if (c.reviewSavedAt != null)
                OfflineNote(c.reviewSavedAt!)
              else if (c.reviewError != null)
                _Note(icon: Icons.error_outline, text: "Your reviews didn't refresh: ${learnErrorMessage(c.reviewError)} Pull down to try again."),
              if (c.reviewsWaiting > 0)
                _Note(icon: Icons.schedule_send_outlined, text: '${c.reviewsWaiting} ${c.reviewsWaiting == 1 ? 'review is' : 'reviews are'} saved on this phone. Offerpath sends them when you are back online.'),
              if (due.isEmpty) ...[
                Text('Nothing due for review', style: text.titleLarge),
                const SizedBox(height: 4),
                Text('Every mistake comes back here: a red check or a hint in a lesson, a prep answer under 6/10, a weak answer in a mock interview or practice, a gap in explain it back.', style: text.bodySmall),
              ] else ...[
                Text('${due.length} to review', style: text.titleLarge),
                const SizedBox(height: 4),
                Text('About ${due.length * reviewMinutesPerCard} min. Interview topics come first.', style: text.bodySmall),
                if (counts.length > 1) ...[
                  const SizedBox(height: 12),
                  Wrap(
                    spacing: 8,
                    children: [
                      ChoiceChip(label: Text('All · ${due.length}'), selected: filter == null, onSelected: (_) => setState(() => _filter = null)),
                      for (final e in counts.entries)
                        ChoiceChip(label: Text('${reviewSourceName(e.key)} · ${e.value}'), selected: filter == e.key, onSelected: (_) => setState(() => _filter = e.key)),
                    ],
                  ),
                ],
                const SizedBox(height: 14),
                FilledButton.icon(onPressed: () => _start(shown), icon: const Icon(Icons.play_arrow), label: const Text('Start review')),
                const SizedBox(height: 12),
                for (final (i, r) in shown.indexed) LineRow(title: r.title, subtitle: r.sourceLabel, last: i == shown.length - 1),
              ],
              if (unreadable > 0)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: Text('$unreadable more ${unreadable == 1 ? 'card needs' : 'cards need'} a newer version of the app, or your desktop.', style: text.bodySmall),
                ),
              if (later.isNotEmpty) ...[
                const SizedBox(height: 24),
                Eyebrow('Coming back later · ${later.length}'),
                const SizedBox(height: 4),
                for (final (i, r) in later.take(12).indexed)
                  LineRow(title: r.title, subtitle: r.sourceLabel, end: EndLabel(reviewDueLabel(r.view.dueAt, now)), last: i == later.take(12).length - 1),
              ],
            ],
          ),
        );
      },
    );
  }
}

class _Note extends StatelessWidget {
  const _Note({required this.icon, required this.text});

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    final o = OpColors.of(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(color: o.elevated, borderRadius: BorderRadius.circular(10)),
      child: Row(
        children: [
          Icon(icon, size: 16, color: o.textSecondary),
          const SizedBox(width: 8),
          Expanded(child: Text(text, style: Theme.of(context).textTheme.bodySmall)),
        ],
      ),
    );
  }
}

/// The cards, one at a time ("Review · 1 of 3"). The list is fixed when the
/// session starts, so a graded card leaving the queue never skips the next.
///
/// - A lesson step comes back as a read-and-predict question. Reading and
///   prediction steps are passed here; a **code step never is**, because the
///   phone can't run its checks: it stays due for the desktop or the web.
/// - A recall card with choices grades itself.
/// - Any other card: answer in your head, "Show the answer", then Missed,
///   Almost or Got it.
class ReviewSessionPage extends StatefulWidget {
  const ReviewSessionPage({required this.controller, required this.cards, this.recorder, super.key});

  final LearnHomeController controller;
  final List<ShownReview> cards;
  final AnswerRecorder? recorder;

  @override
  State<ReviewSessionPage> createState() => _ReviewSessionPageState();
}

/// How a card ended in this session.
enum _End { gotIt, again, computer, skipped, removed }

class _ReviewSessionPageState extends State<ReviewSessionPage> {
  int _index = 0;
  final Map<int, _End> _ends = {};
  bool _anyWaiting = false;

  // The card on screen.
  bool _busy = false;
  Object? _error;
  bool _answerShown = false;
  int? _picked;
  ReviewGradeResult? _result;

  // Lesson steps.
  PluginContent? _content;
  Object? _contentError;
  _End? _stepEnd;
  DateTime _started = DateTime.now();

  LearnHomeController get c => widget.controller;
  bool get _finished => _index >= widget.cards.length;
  ShownReview get _card => widget.cards[_index];
  bool get _last => _index + 1 >= widget.cards.length;

  @override
  void initState() {
    super.initState();
    _open();
  }

  /// Resets the page for the card at [_index].
  void _open() {
    _busy = false;
    _error = null;
    _answerShown = false;
    _picked = null;
    _result = null;
    _content = null;
    _contentError = null;
    _stepEnd = null;
    _started = DateTime.now();
    if (!_finished && _card.byStep) _loadStep();
  }

  Future<void> _loadStep() async {
    final at = _index;
    try {
      final content = await c.content(_card.view.pluginId);
      if (mounted && at == _index) setState(() => _content = content);
    } catch (e) {
      if (mounted && at == _index) setState(() => _contentError = e);
    }
  }

  void _next(_End end) {
    setState(() {
      _ends[_index] = end;
      _index++;
      _open();
    });
  }

  /// Runs one change on the server; a failure shows on the card, which stays.
  Future<T?> _try<T>(Future<T> Function() work) async {
    if (_busy) return null;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      return await work();
    } catch (e) {
      if (mounted) setState(() => _error = e);
      return null;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _grade(ReviewGrade grade) async {
    final result = await _try(() => c.gradeReview(_card.view, grade: grade));
    if (result == null || !mounted) return;
    _anyWaiting |= result.waiting;
    _next(grade == ReviewGrade.gotIt ? _End.gotIt : _End.again);
  }

  Future<void> _choose(int choice) async {
    if (_result != null || _busy) return;
    setState(() => _picked = choice);
    final result = await _try(() => c.gradeReview(_card.view, choice: choice));
    if (!mounted) return;
    setState(() {
      _result = result;
      if (result == null) _picked = null;
    });
    _anyWaiting |= result?.waiting ?? false;
  }

  Future<void> _remove() async {
    final ok = await confirmDialog(context, title: 'Remove this card?', message: 'It leaves your Review queue on every device. A new mistake on the same thing brings it back.', confirm: 'Remove');
    if (!ok || !mounted) return;
    final done = await _try(() async {
      await c.removeReview(_card.view);
      return true;
    });
    if (done == true && mounted) _next(_End.removed);
  }

  // -- Lesson steps -------------------------------------------------------------

  /// Steps the phone can really pass. Everything else is code its checks must
  /// run, a newer kind included.
  static bool _canPass(PlayStep step) => const {'read', 'predict', 'explain'}.contains(step.kind);

  StepEvent _event(PlayStep step, String type, {Map<String, dynamic>? attempt}) => StepEvent(
    pluginId: _card.view.pluginId,
    stepKey: step.key,
    type: type,
    contentHash: step.contentHash,
    pluginVersion: _content!.version,
    ms: DateTime.now().difference(_started).inMilliseconds.clamp(0, 2 * 60 * 1000),
    attempt: attempt,
  );

  /// Right first time is a clean review; a miss counts as needing the answer.
  /// A code step only sends the time studied: never a pass for code that
  /// wasn't run.
  Future<void> _stepDone(PlayStep step, bool clean) async {
    if (_stepEnd != null) return;
    if (!_canPass(step)) {
      setState(() => _stepEnd = _End.computer);
      await c.record(_event(step, 'START'), refreshAfter: false);
      return;
    }
    final outcome = await _try(() => c.passReview(_card.view, _event(step, 'PASS', attempt: {'failedRuns': 0, 'hints': 0, 'solution': !clean})));
    if (outcome == null || !mounted) return;
    setState(() {
      _anyWaiting |= outcome == EventOutcome.waiting;
      if (outcome == EventOutcome.refused) {
        _stepEnd = _End.skipped;
        _error = const ApiException(status: 400, type: 'refused', title: "The server didn't take this review, so the card stays due.");
      } else {
        _stepEnd = clean ? _End.gotIt : _End.again;
      }
    });
  }

  // -- Where the card came from ----------------------------------------------------

  Future<void> _openPlace(ReviewPlace place) async {
    final view = _card.view;
    final api = c.api.api;
    switch (place.kind) {
      case ReviewPlaceKind.step:
        await openStep(context, c, place.step!);
      case ReviewPlaceKind.mock:
        await openMockInterview(context, place.id);
      case ReviewPlaceKind.prep:
        await openPrep(context, place.id);
      case ReviewPlaceKind.call:
      case ReviewPlaceKind.room:
        // The review opens only once the call or room has ended.
        await pushLearn<void>(context, (_) => PracticeReviewPage(api: api, kind: place.kind == ReviewPlaceKind.call ? PracticeKind.call : PracticeKind.room, id: place.id));
      case ReviewPlaceKind.prepQuestion:
        final prep = await _try(() => api.getPrep(place.id));
        if (prep == null || !mounted) return;
        final question = prep.questions.where((q) => q.id == place.questionId).firstOrNull;
        if (question == null) {
          await openPrep(context, place.id);
          return;
        }
        var counted = false;
        await pushLearn<void>(
          context,
          (_) => PrepPracticePage(api: api, prepId: prep.id, question: question, onAnswered: (q) => counted |= (q.score ?? 0) >= lowAnswerScore),
        );
        // The server counts a good answer to a due card as its review, so
        // grading it here too would count it twice.
        if (!counted || !mounted) return;
        c.markReviewed(view);
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Good answer: that counts as reviewing this card.')));
        _next(_End.gotIt);
    }
  }

  // -- The page ----------------------------------------------------------------------

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    if (_finished) return _done(context);
    return Scaffold(
      appBar: AppBar(title: Text('Review · ${_index + 1} of ${widget.cards.length}')),
      body: ListView(
        key: ValueKey(_card.view.id),
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          StepSegments(total: widget.cards.length, current: _index, done: _ends.keys.toSet()),
          const SizedBox(height: 14),
          Eyebrow(_card.sourceLabel, tone: OpTone.focus),
          const SizedBox(height: 6),
          Semantics(header: true, child: Text(_card.title, style: text.titleLarge)),
          const SizedBox(height: 10),
          if (_card.prompt.isNotEmpty) ...[SimpleMarkdown(_card.prompt, fontSize: 16), const SizedBox(height: 14)],
          ...(_card.byStep
              ? _step(context)
              : (_card.view.card!.options.isNotEmpty ? _choices(context) : _selfGraded(context))),
          if (_error != null) ...[const SizedBox(height: 12), _Note(icon: Icons.error_outline, text: learnErrorMessage(_error))],
          const SizedBox(height: 12),
          ..._foot(context),
        ],
      ),
    );
  }

  List<Widget> _selfGraded(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final card = _card.view.card!;
    if (!_answerShown) {
      return [
        Text('Say your answer out loud or in your head first. Then check it.', style: text.bodySmall),
        const SizedBox(height: 12),
        FilledButton(onPressed: () => setState(() => _answerShown = true), child: const Text('Show the answer')),
      ];
    }
    return [
      OpCard(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Eyebrow(card.said == null ? 'Answer' : 'A stronger answer'),
            const SizedBox(height: 6),
            SimpleMarkdown(card.answer == null ? 'Compare with what you know, then grade yourself.' : proseOnly(card.answer!)),
            if (card.note != null) ...[const SizedBox(height: 10), SimpleMarkdown(proseOnly(card.note!), fontSize: 14, color: OpColors.of(context).textSecondary)],
            if (card.said != null) ...[
              const SizedBox(height: 12),
              const Eyebrow('What you said then'),
              const SizedBox(height: 4),
              Text('“${card.said}”', style: text.bodySmall),
            ],
          ],
        ),
      ),
      const SizedBox(height: 14),
      Text('How did it go?', style: text.labelMedium),
      const SizedBox(height: 8),
      for (final g in ReviewGrade.values)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: SizedBox(
            width: double.infinity,
            child: g == ReviewGrade.gotIt ? FilledButton(onPressed: _busy ? null : () => _grade(g), child: _gradeLabel(g)) : OutlinedButton(onPressed: _busy ? null : () => _grade(g), child: _gradeLabel(g)),
          ),
        ),
    ];
  }

  Widget _gradeLabel(ReviewGrade g) => Text('${g.label} · ${inDays(reviewIntervalDays(_card.view, g))}');

  List<Widget> _choices(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final o = OpColors.of(context);
    final card = _card.view.card!;
    final result = _result;
    return [
      for (final (i, option) in card.options.indexed)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: _Option(
            text: option,
            right: result != null && i == result.correctIndex,
            wrong: result != null && i == _picked && result.correct != true,
            picked: i == _picked,
            onTap: result != null || _busy ? null : () => _choose(i),
          ),
        ),
      if (result != null) ...[
        Semantics(
          liveRegion: true,
          child: Text(result.correct == true ? 'Right.' : 'Not this time. It comes back tomorrow.', style: text.titleSmall?.copyWith(color: result.correct == true ? o.success : o.error)),
        ),
        if (card.explanation != null) ...[const SizedBox(height: 6), SimpleMarkdown(card.explanation!, fontSize: 14)],
        const SizedBox(height: 14),
        FilledButton(onPressed: () => _next(result.correct == true ? _End.gotIt : _End.again), child: Text(_last ? 'Finish' : 'Next card')),
      ],
    ];
  }

  List<Widget> _step(BuildContext context) {
    final view = _card.view;
    final note = view.card?.note;
    final step = _content?.find(view.stepId)?.$2;
    final skip = OutlinedButton(onPressed: () => _next(_End.skipped), child: Text(_last ? 'Finish' : 'Next card'));
    if (_contentError != null) {
      final missing = _contentError is ApiException && (_contentError as ApiException).status == 404;
      return [
        _Note(
          icon: Icons.desktop_windows_outlined,
          text: missing ? 'This lesson is not on the phone. Do the step again on your desktop or the web.' : "This lesson isn't on the phone yet: ${learnErrorMessage(_contentError)}",
        ),
        if (!missing) ...[
          FilledButton(
            onPressed: () => setState(() {
              _contentError = null;
              _loadStep();
            }),
            child: const Text('Try again'),
          ),
          const SizedBox(height: 8),
        ],
        skip,
      ];
    }
    if (_content == null) return const [Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))];
    if (step == null) return [const _Note(icon: Icons.info_outline, text: 'The lesson changed and this step is not in it any more.'), skip];

    return [
      if (note != null) ...[SimpleMarkdown(proseOnly(note), fontSize: 14, color: OpColors.of(context).textSecondary), const SizedBox(height: 12)],
      ..._question(context, step),
      const SizedBox(height: 14),
      _explainCard(step),
      if (_stepEnd != null) ...[
        const SizedBox(height: 14),
        if (_stepEnd == _End.computer)
          const _Note(icon: Icons.desktop_windows_outlined, text: "This card stays due. The phone can't run its checks: pass the step again on your desktop or the web, and it moves further out."),
        FilledButton(onPressed: _busy ? null : () => _next(_stepEnd!), child: Text(_last ? 'Finish' : 'Next card')),
      ],
    ];
  }

  List<Widget> _question(BuildContext context, PlayStep step) {
    // A weak explanation can put a step here that was never passed: its
    // solution (the fix, the gap question) then stays shut, as on its page.
    final passed = _card.view.reason != 'EXPLAIN_LOW';
    final q = step.wrongLine ?? (passed ? step.fillGap : null);
    if (q != null) {
      return [
        if (step.task != null) ...[SimpleMarkdown(step.task!, fontSize: 14.5), const SizedBox(height: 12)],
        PredictCard(key: ValueKey(step.key), eyebrow: 'Read and predict', question: q, explainAllowed: passed, onAnswered: (clean) => _stepDone(step, clean)),
      ];
    }
    if (step.kind == 'predict' && step.choices.isNotEmpty) {
      return [
        PredictCard(
          key: ValueKey(step.key),
          eyebrow: 'Review',
          question: PhoneQuestion(kind: 'predict', prompt: step.task ?? 'Your answer', code: step.starter ?? '', choices: step.choices, answer: step.answer ?? 0),
          explainAllowed: true,
          onAnswered: (clean) => _stepDone(step, clean),
        ),
      ];
    }
    // Nothing to predict: read it again and say honestly whether it stuck.
    return [
      if (step.concept != null) SimpleMarkdown(step.concept!, fontSize: 14.5),
      if (step.task != null) ...[const SizedBox(height: 12), const SectionLabel('The task'), SimpleMarkdown(step.task!, fontSize: 14.5)],
      const SizedBox(height: 16),
      if (_stepEnd == null)
        _canPass(step)
            ? Row(
                children: [
                  Expanded(
                    child: OutlinedButton(onPressed: _busy ? null : () => _stepDone(step, false), child: const Text('Not yet')),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton(onPressed: _busy ? null : () => _stepDone(step, true), child: const Text('I know how')),
                  ),
                ],
              )
            : FilledButton(onPressed: () => _stepDone(step, true), child: const Text('I read it again')),
    ];
  }

  Widget _explainCard(PlayStep step) {
    final text = Theme.of(context).textTheme;
    return OpCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('Explain it back', style: text.titleSmall),
          const SizedBox(height: 6),
          Text('“Explain to an interviewer: ${step.title}.”', style: text.bodyMedium),
          const SizedBox(height: 10),
          FilledButton.tonalIcon(
            onPressed: () => pushLearn<void>(context, (_) => ExplainBackPage(api: c.api, pluginId: _card.view.pluginId, step: step, pluginTitle: _content?.title ?? '', recorder: widget.recorder)),
            icon: const Icon(Icons.mic_none),
            label: const Text('Speak or type'),
          ),
        ],
      ),
    );
  }

  /// Where the card came from, the lesson that teaches it, skip and remove.
  List<Widget> _foot(BuildContext context) {
    final card = _card.view.card;
    final link = card?.link;
    final place = _card.byStep ? null : reviewPlace(link);
    final lesson = _card.byStep ? null : card?.lesson;
    final open = _result == null && _stepEnd == null;
    return [
      if (place != null) TextButton.icon(onPressed: _busy ? null : () => _openPlace(place), icon: const Icon(Icons.open_in_new, size: 18), label: Text(place.label)),
      if (lesson != null)
        TextButton.icon(
          onPressed: _busy ? null : () => openStep(context, c, StepTarget(pluginId: lesson.pluginId, lessonId: lesson.lessonId, stepId: lesson.stepId)),
          icon: const Icon(Icons.school_outlined, size: 18),
          label: Text('Practise it in Learn: ${lesson.name}'),
        ),
      if (open)
        Wrap(
          alignment: WrapAlignment.spaceBetween,
          children: [
            TextButton(onPressed: _busy ? null : () => _next(_End.skipped), child: const Text('Skip for now')),
            TextButton(onPressed: _busy ? null : _remove, child: const Text('Remove this card')),
          ],
        ),
    ];
  }

  Widget _done(BuildContext context) {
    final text = Theme.of(context).textTheme;
    int count(_End e) => _ends.values.where((v) => v == e).length;
    final got = count(_End.gotIt), again = count(_End.again), computer = count(_End.computer), skipped = count(_End.skipped);
    return Scaffold(
      appBar: AppBar(title: const Text('Review')),
      body: ListView(
        padding: pagePadding,
        children: [
          Text('Reviews done', style: text.titleLarge),
          const SizedBox(height: 6),
          Text('$got of ${widget.cards.length - count(_End.removed)} got it.', style: text.bodyMedium),
          if (again > 0) Text('$again to see again. The ones you missed come back tomorrow.', style: text.bodyMedium),
          if (computer > 0) Text('$computer lesson ${computer == 1 ? 'step waits' : 'steps wait'} for your desktop or the web, where the checks run.', style: text.bodyMedium),
          if (skipped > 0) Text('$skipped skipped.', style: text.bodyMedium),
          if (_anyWaiting) ...[
            const SizedBox(height: 12),
            const _Note(icon: Icons.schedule_send_outlined, text: "You're offline. Your reviews are saved on this phone and sent when you're back online."),
          ],
          const SizedBox(height: 16),
          FilledButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Done')),
        ],
      ),
    );
  }
}

/// One choice of a recall card: right and wrong have an icon, never only a colour.
class _Option extends StatelessWidget {
  const _Option({required this.text, required this.right, required this.wrong, required this.picked, this.onTap});

  final String text;
  final bool right;
  final bool wrong;
  final bool picked;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final o = OpColors.of(context);
    final color = right ? o.success : (wrong ? o.error : (picked ? o.primary : o.border));
    return Material(
      color: right ? o.successSubtle : (wrong ? o.errorSubtle : o.elevated),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: color),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: touchTarget),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              Expanded(child: Text.rich(TextSpan(children: inlineMarkdown(text, (Theme.of(context).textTheme.bodyMedium ?? const TextStyle()).copyWith(color: o.textPrimary))))),
              if (right) Icon(Icons.check, size: 18, color: o.success, semanticLabel: 'Right answer'),
              if (wrong) Icon(Icons.close, size: 18, color: o.error, semanticLabel: 'Your choice, wrong'),
            ],
          ),
        ),
      ),
    );
  }
}
