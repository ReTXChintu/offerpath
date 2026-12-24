import 'package:flutter/material.dart';

import '../../models/interview_prep.dart' show prepErrorMessage;
import '../../models/playgrounds.dart';
import '../../services/api_client.dart';
import '../../services/learn_api.dart';
import '../prep_widgets.dart';
import '../ui.dart';
import '../voice.dart';
import 'answer_recorder.dart';

/// "Explain it back" on the phone: say (or type) what the step teaches, as
/// you would to an interviewer, and get it graded line by line, like a prep
/// answer. A recording is written down by the API with the user's OpenAI
/// key and not kept; without a key the phone's own dictation is used, and
/// typing always works.
class ExplainBackPage extends StatefulWidget {
  const ExplainBackPage({required this.api, required this.pluginId, required this.step, this.pluginTitle = '', this.lessonTitle = '', this.recorder, this.voice, super.key});

  final LearnApi api;
  final String pluginId;
  final PlayStep step;

  /// For the grader: which plugin and lesson the step belongs to.
  final String pluginTitle;
  final String lessonTitle;

  /// Injected so the page is testable without a microphone.
  final AnswerRecorder? recorder;
  final VoiceInput? voice;

  @override
  State<ExplainBackPage> createState() => _ExplainBackPageState();
}

enum _Mic { none, server, device }

class _ExplainBackPageState extends State<ExplainBackPage> {
  late final AnswerRecorder _recorder = widget.recorder ?? PlatformAnswerRecorder();
  late final VoiceInput _voice = widget.voice ?? PlatformVoiceInput();
  final _text = TextEditingController();

  _Mic _mic = _Mic.none;
  bool _recording = false;
  bool _writing = false;
  bool _grading = false;
  bool _spoken = false;
  String? _error;
  ExplainGrade? _grade;
  String _before = '';

  PlayStep get _step => widget.step;

  String get question => _step.kind == 'explain' && _step.prompt != null ? _step.prompt! : 'Explain to an interviewer: ${_step.title}.';

  List<String> get keyPoints => _step.keyPoints.isNotEmpty ? _step.keyPoints : [if (_step.interview != null) _step.interview!];

  @override
  void initState() {
    super.initState();
    _chooseMic();
  }

  Future<void> _chooseMic() async {
    final server = await widget.api.speechAvailable();
    var mic = server ? _Mic.server : _Mic.none;
    if (!server) {
      try {
        if (await _voice.prepare()) mic = _Mic.device;
      } catch (_) {
        // Typing still works.
      }
    }
    if (mounted) setState(() => _mic = mic);
  }

  @override
  void dispose() {
    if (_recording) _recorder.stop();
    _recorder.dispose();
    if (_mic == _Mic.device) _voice.stop();
    _text.dispose();
    super.dispose();
  }

  Future<void> _toggle() async => _recording ? _stop() : _start();

  Future<void> _start() async {
    if (_recording || _writing) return;
    setState(() => _error = null);
    if (_mic == _Mic.device) {
      _before = _text.text.trim();
      setState(() {
        _recording = true;
        _spoken = true;
      });
      await _voice.start((t) {
        if (!mounted) return;
        _text.text = _before.isEmpty ? t : '$_before $t';
      });
      return;
    }
    final ok = await _recorder.start();
    if (!mounted) return;
    if (!ok) {
      setState(() => _error = "Offerpath can't use the microphone. Allow it in the phone's settings, or type your answer.");
      return;
    }
    setState(() => _recording = true);
  }

  Future<void> _stop() async {
    if (!_recording) return;
    if (_mic == _Mic.device) {
      await _voice.stop();
      if (mounted) setState(() => _recording = false);
      return;
    }
    setState(() {
      _recording = false;
      _writing = true;
    });
    try {
      final audio = await _recorder.stop();
      if (audio == null) return;
      final text = await widget.api.transcribe(audio.bytes, audio.mimeType, context: '$question ${_step.interview ?? ''}');
      if (!mounted) return;
      if (text.isEmpty) {
        setState(() => _error = "Nothing was heard. Try again a little closer to the phone.");
      } else {
        final before = _text.text.trim();
        _text.text = before.isEmpty ? text : '$before $text';
        _spoken = true;
      }
    } catch (e) {
      if (mounted) setState(() => _error = prepErrorMessage(e));
    } finally {
      if (mounted) setState(() => _writing = false);
    }
  }

  Future<void> _submit() async {
    final answer = _text.text.trim();
    if (answer.isEmpty) {
      setState(() => _error = 'Say or write your answer first.');
      return;
    }
    if (_recording) await _stop();
    setState(() {
      _grading = true;
      _error = null;
    });
    try {
      final grade = await widget.api.explainBack(pluginId: widget.pluginId, stepKey: _step.key, answer: answer, spoken: _spoken, question: question, keyPoints: keyPoints, stepContext: {
        'pluginTitle': widget.pluginTitle,
        'lessonTitle': widget.lessonTitle,
        'stepTitle': _step.title,
        'language': _step.lang,
        'concept': _step.concept,
        'task': _step.task,
        'interview': _step.interview,
      });
      if (mounted) setState(() => _grade = grade);
    } catch (e) {
      if (!mounted) return;
      final missing = e is ApiException && e.status == 404;
      // The answer stays in the box, so nothing said is lost.
      setState(() => _error = missing ? "Grading explanations isn't on your Offerpath server yet. Update it, then try again." : prepErrorMessage(e));
    } finally {
      if (mounted) setState(() => _grading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Explain it back')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          Text(
            '“$question”',
            style: TextStyle(fontSize: 17, height: 1.5, fontWeight: FontWeight.w600, color: tone.strong),
          ),
          const SizedBox(height: 6),
          Text('Answer as you would out loud, in about a minute.', style: TextStyle(fontSize: 13, color: tone.muted)),
          const SizedBox(height: 20),
          if (_grade == null) ..._composer(tone) else ..._result(tone, _grade!),
        ],
      ),
    );
  }

  List<Widget> _composer(LearnTone tone) => [
    if (_mic != _Mic.none) ...[
      Center(
        child: GestureDetector(
          onLongPressStart: (_) => _start(),
          onLongPressEnd: (_) => _stop(),
          child: Semantics(
            button: true,
            label: _recording ? 'Stop recording' : 'Record your answer',
            child: Material(
              color: _recording ? tone.fail : tone.accent,
              shape: const CircleBorder(),
              child: InkWell(
                customBorder: const CircleBorder(),
                onTap: _writing || _grading ? null : _toggle,
                child: SizedBox(
                  width: 72,
                  height: 72,
                  child: _writing
                      ? const Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator(strokeWidth: 2.5))
                      : Icon(_recording ? Icons.stop : Icons.mic, size: 30, color: Theme.of(context).colorScheme.onPrimary),
                ),
              ),
            ),
          ),
        ),
      ),
      const SizedBox(height: 8),
      Text(
        _writing
            ? 'Writing it down…'
            : _recording
            ? 'Listening. Tap to stop.'
            : 'Tap or hold to speak · or type',
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 12.5, color: tone.muted),
      ),
      const SizedBox(height: 16),
    ],
    TextField(
      controller: _text,
      minLines: 5,
      maxLines: 14,
      keyboardType: TextInputType.multiline,
      textCapitalization: TextCapitalization.sentences,
      decoration: const InputDecoration(labelText: 'Your answer', alignLabelWithHint: true),
    ),
    if (_error != null) ...[const SizedBox(height: 8), Text(_error!, style: TextStyle(color: tone.fail, fontSize: 13, height: 1.4))],
    const SizedBox(height: 12),
    FilledButton.icon(
      onPressed: _grading || _writing ? null : _submit,
      icon: _grading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.send, size: 18),
      label: Text(_grading ? 'Grading…' : 'Grade my answer'),
    ),
    if (_mic == _Mic.server)
      Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Text('Your recording is written down with your OpenAI key and then deleted.', style: TextStyle(fontSize: 11.5, color: tone.muted)),
      )
    else if (_mic == _Mic.device)
      Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Text('Dictation runs on your phone. Only the text is sent.', style: TextStyle(fontSize: 11.5, color: tone.muted)),
      ),
  ];

  List<Widget> _result(LearnTone tone, ExplainGrade g) {
    final f = g.feedback;
    return [
      LearnPanel(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.baseline,
              textBaseline: TextBaseline.alphabetic,
              children: [
                Text(
                  formatPrepScore(g.score),
                  style: TextStyle(fontSize: 30, fontWeight: FontWeight.w800, color: prepScoreColor(context, g.score), height: 1),
                ),
                const SizedBox(width: 10),
                Text('score', style: TextStyle(fontSize: 12, color: tone.muted)),
              ],
            ),
            if (f.feedback.isNotEmpty) ...[const SizedBox(height: 12), Text(f.feedback, style: TextStyle(fontSize: 14, color: tone.body, height: 1.55))],
          ],
        ),
      ),
      if (f.corrections.isNotEmpty) ...[
        const SizedBox(height: 20),
        const SectionLabel('Line by line'),
        for (final (quote, problem, better) in f.corrections)
          Container(
            margin: const EdgeInsets.only(bottom: 10),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: tone.card,
              border: Border.all(color: tone.line),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '“$quote”',
                  style: TextStyle(fontSize: 13.5, color: tone.fail, decoration: TextDecoration.lineThrough, height: 1.45),
                ),
                const SizedBox(height: 4),
                Text(problem, style: TextStyle(fontSize: 13.5, color: tone.body, height: 1.45)),
                const SizedBox(height: 6),
                Text(
                  'Say instead: $better',
                  style: const TextStyle(fontSize: 13.5, color: LearnTone.pass, height: 1.45, fontWeight: FontWeight.w600),
                ),
              ],
            ),
          ),
      ],
      if (f.improvedAnswer != null) ...[
        const SizedBox(height: 16),
        const SectionLabel('A stronger answer (yours, with the fixes)'),
        Text(f.improvedAnswer!, style: TextStyle(fontSize: 14, color: tone.body, height: 1.6)),
      ],
      if (f.covered.isNotEmpty) ...[const SizedBox(height: 20), const SectionLabel('Covered'), PrepPoints(f.covered, icon: Icons.check_circle_outline, color: LearnTone.pass)],
      if (f.missed.isNotEmpty) ...[const SizedBox(height: 16), const SectionLabel('Missed'), PrepPoints(f.missed, icon: Icons.radio_button_unchecked, color: LearnTone.warn)],
      const SizedBox(height: 24),
      FilledButton.tonalIcon(onPressed: () => setState(() => _grade = null), icon: const Icon(Icons.replay), label: const Text('Say it again')),
    ];
  }
}
