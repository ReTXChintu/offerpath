import 'package:flutter/material.dart';

import '../../models/playgrounds.dart';
import '../../state/learn_home_controller.dart';
import '../assistant_page.dart';
import '../simple_markdown.dart';
import '../ui.dart';
import 'answer_recorder.dart';
import 'explain_back_page.dart';
import 'play_widgets.dart';
import 'study_clock.dart';
import 'tutor_policy.dart';

/// One plugin step on the phone. Reading steps are read and marked done;
/// a plugin's own predict steps are answered here; code steps are **read
/// and predicted** ("which line is wrong?", "which line fills the gap?"),
/// because the checks run on the desktop. Help follows the tutor policy:
/// hints have no code, and anything that shows the answer is behind the
/// same gate as the desktop's solution.
class PlayStepPage extends StatefulWidget {
  const PlayStepPage({required this.controller, required this.content, required this.stepKey, this.passed = false, this.recorder, super.key});

  final LearnHomeController controller;
  final PluginContent content;
  final String stepKey;

  /// Passed already (on any device): the answer is free to see.
  final bool passed;

  /// For tests: the explain-back page's recorder.
  final AnswerRecorder? recorder;

  @override
  State<PlayStepPage> createState() => _PlayStepPageState();
}

class _PlayStepPageState extends State<PlayStepPage> {
  late final StudyClock _clock = StudyClock(onFull: () => _send('START'));
  late bool _passed = widget.passed;
  int _hints = 0;
  bool _confirmed = false;
  bool _solutionSent = false;
  String? _gateNote;

  (PlayLesson, PlayStep, int)? get _found => widget.content.find(widget.stepKey);

  @override
  void initState() {
    super.initState();
    if (_found != null) _send('START');
  }

  @override
  void dispose() {
    final ms = _clock.take();
    if (ms > 0 && _found != null) _send('START', ms: ms);
    _clock.dispose();
    super.dispose();
  }

  void _send(String type, {int? ms, Map<String, dynamic>? attempt}) {
    final found = _found;
    if (found == null) return;
    final event = StepEvent(
      pluginId: widget.content.pluginId,
      stepKey: found.$2.key,
      type: type,
      contentHash: found.$2.contentHash,
      pluginVersion: widget.content.version,
      ms: ms ?? _clock.take(),
      attempt: attempt,
    );
    widget.controller.record(event, refreshAfter: false);
  }

  bool get _allowed => solutionAllowed(passed: _passed, hintsOpened: _hints, secondsOnStep: _clock.secondsOpen, confirmed: _confirmed);

  void _openHint(PlayStep step) {
    if (_hints >= step.hints.length) return;
    setState(() => _hints++);
    _send('HINT');
  }

  /// Opens what shows the answer: through the gate, or after "show it anyway".
  Future<void> _openAnswer() async {
    if (!_allowed) {
      setState(() => _gateNote = solutionGateReason);
      final yes = await showDialog<bool>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('Show the answer?'),
          content: const Text('This shows most of the answer. A hint first helps you learn it better. Show it anyway?'),
          actions: [
            TextButton(onPressed: () => Navigator.pop(c, false), child: const Text('Not yet')),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: const Text('Show it anyway')),
          ],
        ),
      );
      if (yes != true || !mounted) return;
    }
    setState(() {
      _confirmed = true;
      _gateNote = null;
    });
    if (!_passed && !_solutionSent) {
      _solutionSent = true;
      _send('SOLUTION');
    }
  }

  void _markDone() {
    if (!_passed) {
      setState(() => _passed = true);
      _send('PASS', attempt: {'failedRuns': 0, 'hints': _hints, 'solution': _solutionSent});
    }
    _goNext();
  }

  void _goNext() {
    final next = widget.content.after(widget.stepKey);
    if (next == null) {
      Navigator.of(context).pop();
      return;
    }
    Navigator.of(context).pushReplacement(
      MaterialPageRoute<void>(
        builder: (_) => LearnDark(
          child: PlayStepPage(controller: widget.controller, content: widget.content, stepKey: next.$2.key),
        ),
      ),
    );
  }

  void _ask(PlayLesson lesson, PlayStep step) {
    final screen = [
      'Plugin: ${widget.content.title}. Lesson: ${lesson.title}. Step: ${step.title}.',
      if (step.concept != null) 'Idea: ${_cut(step.concept!, 1500)}',
      if (step.task != null) 'Task: ${_cut(step.task!, 800)}',
      if (step.starter != null) 'Starter code:\n${_cut(step.starter!, 800)}',
      'I am reading this on my phone. Teach me and ask me questions; do not write the answer code for me.',
    ].join('\n');
    openAssistant(context, widget.controller.api.api, page: lessonAssistantPage, screen: screen);
  }

  static String _cut(String s, int max) => s.length <= max ? s : '${s.substring(0, max)}…';

  void _explainBack(PlayStep step) {
    pushLearn<void>(context, (_) => ExplainBackPage(api: widget.controller.api, pluginId: widget.content.pluginId, step: step, pluginTitle: widget.content.title, lessonTitle: _found?.$1.title ?? '', recorder: widget.recorder));
  }

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final found = _found;
    if (found == null) {
      return Scaffold(
        appBar: AppBar(title: Text(widget.content.title)),
        body: const LearnMessage(title: 'Step not found', body: 'This step is not in the plugin any more. Go back and pick another.'),
      );
    }
    final (lesson, step, index) = found;
    final next = widget.content.after(widget.stepKey);
    return Listener(
      onPointerDown: (_) => _clock.touch(),
      child: Scaffold(
        appBar: AppBar(
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(lesson.title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
              Text('${widget.content.title} · step $index of ${lesson.steps.length}', style: TextStyle(fontSize: 12, color: tone.muted)),
            ],
          ),
        ),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          children: [
            if (widget.controller.savedAt != null) OfflineNote(widget.controller.savedAt!),
            Row(
              children: [
                Expanded(
                  child: Text(
                    step.title,
                    style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: tone.strong, height: 1.3),
                  ),
                ),
                if (_passed) const Icon(Icons.check_circle, color: LearnTone.pass, size: 20),
              ],
            ),
            const SizedBox(height: 12),
            if (step.concept != null) ...[SimpleMarkdown(step.concept!, fontSize: 14.5), const SizedBox(height: 16)],
            if (step.interview != null) ...[_say(step), const SizedBox(height: 16)],
            ..._body(step),
            const SizedBox(height: 20),
            OutlinedButton.icon(onPressed: () => _ask(lesson, step), icon: const Icon(Icons.auto_awesome, size: 18), label: const Text('Ask the tutor about this')),
            if (step.needsDesk || step.kind == 'explain') ...[
              const SizedBox(height: 10),
              FilledButton.tonalIcon(onPressed: _goNext, icon: const Icon(Icons.arrow_forward), label: Text(next == null ? 'Back to the lessons' : 'Next step')),
            ],
          ],
        ),
      ),
    );
  }

  Widget _say(PlayStep step) {
    final tone = LearnTone.of(context);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tone.card,
        border: Border.all(color: tone.accent.withValues(alpha: 0.4)),
        borderRadius: BorderRadius.circular(14),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Say this in the interview',
            style: TextStyle(fontWeight: FontWeight.w700, color: tone.strong),
          ),
          const SizedBox(height: 6),
          SimpleMarkdown(step.interview!, fontSize: 14, color: tone.body),
          const SizedBox(height: 8),
          TextButton.icon(onPressed: () => _explainBack(step), icon: const Icon(Icons.mic_none, size: 18), label: const Text('Explain it back')),
        ],
      ),
    );
  }

  List<Widget> _body(PlayStep step) {
    final tone = LearnTone.of(context);
    switch (step.kind) {
      case 'read':
        return [FilledButton(onPressed: _markDone, child: Text(widget.content.after(widget.stepKey) == null ? 'Done' : 'Done, next step'))];
      case 'predict':
        return [
          if (step.task != null) ...[SimpleMarkdown(step.task!, fontSize: 14.5), const SizedBox(height: 12)],
          PredictCard(
            question: PhoneQuestion(kind: 'predict', prompt: 'Your answer', code: step.starter ?? '', choices: step.choices, answer: step.answer ?? 0),
            onAnswered: (_) => _markDone(),
          ),
        ];
      case 'explain':
        return [
          if (step.prompt != null) SimpleMarkdown(step.prompt!, fontSize: 15),
          const SizedBox(height: 12),
          FilledButton.icon(onPressed: () => _explainBack(step), icon: const Icon(Icons.mic_none), label: const Text('Explain it back')),
        ];
    }
    // Code, files, tests and projects: read and predict.
    final wrong = step.wrongLine;
    final gap = step.fillGap;
    return [
      if (step.task != null) ...[const SectionLabel('Your task'), SimpleMarkdown(step.task!, fontSize: 14.5), const SizedBox(height: 16)],
      if (wrong != null)
        PredictCard(eyebrow: 'Read and predict', question: wrong, explainAllowed: _allowed, onShowFix: _openAnswer)
      else if (step.starter != null) ...[
        const SectionLabel('The starter'),
        CodeBlock(step.starter!, language: step.lang),
      ],
      if (step.hints.isNotEmpty) ...[
        const SizedBox(height: 16),
        const SectionLabel('Stuck? Help comes one step at a time'),
        for (var i = 0; i < _hints && i < step.hints.length; i++)
          Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: LearnPanel(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Hint ${i + 1}',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: tone.muted),
                  ),
                  const SizedBox(height: 4),
                  SimpleMarkdown(stripCodeBlocks(step.hints[i]), fontSize: 14),
                ],
              ),
            ),
          ),
        if (_hints < step.hints.length)
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(onPressed: () => _openHint(step), icon: const Icon(Icons.lightbulb_outline, size: 18), label: Text('Hint ${_hints + 1}')),
          ),
      ],
      if (gap != null) ...[
        const SizedBox(height: 12),
        if (_allowed)
          PredictCard(eyebrow: 'Finish it in your head', question: gap, explainAllowed: true)
        else ...[
          OutlinedButton.icon(onPressed: _openAnswer, icon: const Icon(Icons.visibility_outlined, size: 18), label: const Text('Finish the answer in your head')),
          if (_gateNote != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(_gateNote!, style: TextStyle(fontSize: 12.5, color: tone.muted)),
            ),
        ],
      ],
      const SizedBox(height: 16),
      Row(
        children: [
          Icon(Icons.desktop_windows_outlined, size: 18, color: tone.muted),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              _passed ? 'You passed this on your computer.' : 'To pass this step, write it on your computer. The checks run there.',
              style: TextStyle(fontSize: 12.5, color: tone.muted, height: 1.4),
            ),
          ),
        ],
      ),
    ];
  }
}
