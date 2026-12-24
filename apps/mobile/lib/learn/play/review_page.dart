import 'package:flutter/material.dart';

import '../../models/playgrounds.dart';
import '../../state/learn_home_controller.dart';
import '../simple_markdown.dart';
import '../ui.dart';
import 'answer_recorder.dart';
import 'explain_back_page.dart';
import 'play_widgets.dart';

/// Review cards: the steps that are due for spaced review today, one card
/// at a time. A code step comes back as a read-and-predict question (the
/// step was passed before, so its answer is free to see). Right first time
/// moves the step further out; a miss brings it back tomorrow.
class ReviewPage extends StatelessWidget {
  const ReviewPage({required this.controller, this.recorder, super.key});

  final LearnHomeController controller;
  final AnswerRecorder? recorder;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        final today = controller.today;
        if (today == null) {
          if (controller.error != null) return LearnErrorView(title: "Couldn't load your review", error: controller.error, onRetry: controller.refresh);
          return const Center(child: CircularProgressIndicator());
        }
        final cards = today.review;
        if (cards.isEmpty) {
          return RefreshIndicator(
            onRefresh: controller.refresh,
            child: const LearnMessage(icon: Icons.task_alt, title: 'Nothing to review today', body: 'Steps you found hard come back here: the next day, then further apart.'),
          );
        }
        final tone = LearnTone.of(context);
        return RefreshIndicator(
          onRefresh: controller.refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
            children: [
              if (controller.savedAt != null) OfflineNote(controller.savedAt!),
              Text(
                '${cards.length} to review today',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800, color: tone.strong),
              ),
              const SizedBox(height: 4),
              Text('About ${cards.length * 2} minutes.', style: TextStyle(fontSize: 13, color: tone.muted)),
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: () async {
                  await pushLearn<void>(context, (_) => ReviewSessionPage(controller: controller, cards: cards, recorder: recorder));
                  await controller.refresh();
                },
                icon: const Icon(Icons.play_arrow),
                label: const Text('Start review'),
              ),
              const SizedBox(height: 20),
              for (final c in cards)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.replay, color: LearnTone.warn),
                  title: Text(c.title),
                  subtitle: Text(c.why),
                ),
            ],
          ),
        );
      },
    );
  }
}

/// The cards, one at a time ("Review · 1 of 3").
class ReviewSessionPage extends StatefulWidget {
  const ReviewSessionPage({required this.controller, required this.cards, this.recorder, super.key});

  final LearnHomeController controller;
  final List<ReviewCard> cards;
  final AnswerRecorder? recorder;

  @override
  State<ReviewSessionPage> createState() => _ReviewSessionPageState();
}

class _ReviewSessionPageState extends State<ReviewSessionPage> {
  int _index = 0;
  PluginContent? _content;
  Object? _error;
  bool _answered = false;
  final _started = DateTime.now();

  ReviewCard get _card => widget.cards[_index];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _content = null;
      _error = null;
      _answered = false;
    });
    try {
      final content = await widget.controller.content(_card.target.pluginId);
      if (mounted) setState(() => _content = content);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  /// Right first time is a clean review; a miss counts as needing the answer.
  void _done(PlayStep step, bool clean) {
    if (_answered) return;
    setState(() => _answered = true);
    final ms = DateTime.now().difference(_started).inMilliseconds.clamp(0, 2 * 60 * 1000);
    widget.controller.record(
      StepEvent(
        pluginId: _card.target.pluginId,
        stepKey: step.key,
        type: 'PASS',
        contentHash: step.contentHash,
        pluginVersion: _content!.version,
        ms: ms,
        attempt: {'failedRuns': 0, 'hints': 0, 'solution': !clean},
      ),
      refreshAfter: false,
    );
  }

  void _next() {
    if (_index + 1 >= widget.cards.length) {
      Navigator.of(context).pop();
      return;
    }
    setState(() => _index++);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final content = _content;
    final found = content?.find(_card.target.key);
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Review · ${_index + 1} of ${widget.cards.length}', style: TextStyle(fontSize: 12, color: tone.muted)),
            Text(_card.title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
          ],
        ),
      ),
      body: _error != null
          ? LearnErrorView(title: "Couldn't open this card", error: _error, onRetry: _load)
          : content == null
          ? const Center(child: CircularProgressIndicator())
          : found == null
          ? LearnMessage(title: 'This step is gone', body: 'The lesson changed and this step is not in it any more.', action: 'Next card', onAction: _next)
          : ListView(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
              children: [
                Text(_card.why, style: TextStyle(fontSize: 12.5, color: tone.muted)),
                const SizedBox(height: 12),
                ..._question(found.$2),
                const SizedBox(height: 14),
                _explainCard(found.$2),
                const SizedBox(height: 16),
                if (_answered) FilledButton(onPressed: _next, child: Text(_index + 1 >= widget.cards.length ? 'Finish' : 'Next card')),
              ],
            ),
    );
  }

  List<Widget> _question(PlayStep step) {
    final q = step.wrongLine ?? step.fillGap;
    if (q != null) {
      return [
        if (step.task != null) ...[SimpleMarkdown(step.task!, fontSize: 14.5), const SizedBox(height: 12)],
        // KeyedSubtree: a new card starts unanswered.
        PredictCard(key: ValueKey(step.key), eyebrow: 'Review', question: q, explainAllowed: true, onAnswered: (clean) => _done(step, clean)),
      ];
    }
    if (step.kind == 'predict' && step.choices.isNotEmpty) {
      return [
        PredictCard(
          key: ValueKey(step.key),
          eyebrow: 'Review',
          question: PhoneQuestion(kind: 'predict', prompt: step.task ?? 'Your answer', code: step.starter ?? '', choices: step.choices, answer: step.answer ?? 0),
          explainAllowed: true,
          onAnswered: (clean) => _done(step, clean),
        ),
      ];
    }
    // Nothing to predict: read it again and say honestly whether it stuck.
    final tone = LearnTone.of(context);
    return [
      if (step.concept != null) SimpleMarkdown(step.concept!, fontSize: 14.5),
      if (step.task != null) ...[const SizedBox(height: 12), const SectionLabel('The task'), SimpleMarkdown(step.task!, fontSize: 14.5)],
      const SizedBox(height: 16),
      if (!_answered)
        Row(
          children: [
            Expanded(
              child: OutlinedButton(onPressed: () => _done(step, false), child: const Text('Not yet')),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: FilledButton(onPressed: () => _done(step, true), child: const Text('I know how')),
            ),
          ],
        )
      else
        Text('Saved. It comes back when it is due again.', style: TextStyle(fontSize: 13, color: tone.muted)),
    ];
  }

  Widget _explainCard(PlayStep step) {
    final tone = LearnTone.of(context);
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: tone.card,
        border: Border.all(color: tone.accent.withValues(alpha: 0.38)),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Explain it back',
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: tone.strong),
          ),
          const SizedBox(height: 6),
          Text('“Explain to an interviewer: ${step.title}.”', style: TextStyle(fontSize: 14, color: tone.body, height: 1.5)),
          const SizedBox(height: 10),
          Align(
            alignment: Alignment.centerLeft,
            child: FilledButton.tonalIcon(
              onPressed: () => pushLearn<void>(context, (_) => ExplainBackPage(api: widget.controller.api, pluginId: _card.target.pluginId, step: step, recorder: widget.recorder)),
              icon: const Icon(Icons.mic_none),
              label: const Text('Speak or type'),
            ),
          ),
        ],
      ),
    );
  }
}
