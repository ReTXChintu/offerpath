import 'dart:async';

import 'package:flutter/material.dart';

import '../models/interview_prep.dart';
import '../services/api_client.dart';
import '../services/learn_api.dart';
import '../state/learn_home_controller.dart';
import '../widgets/common.dart';
import 'assistant_page.dart';
import 'play/learn_home_page.dart';
import 'technology_concepts_page.dart';
import 'prep_widgets.dart';
import 'ui.dart';

/// One "Learn first" lesson: written when first opened (the page waits for
/// it), then read and marked learned. Once written it opens without AI, and
/// without a connection from the copy saved on the phone.
class PrepLessonPage extends StatefulWidget {
  const PrepLessonPage({required this.api, required this.prepId, required this.lesson, this.onChanged, this.pollEvery = const Duration(seconds: 4), super.key});

  final ApiClient api;
  final String prepId;
  final PrepLesson lesson;

  /// Told about every new copy of the prep, so the prep screen updates.
  final ValueChanged<Prep>? onChanged;
  final Duration pollEvery;

  @override
  State<PrepLessonPage> createState() => _PrepLessonPageState();
}

class _PrepLessonPageState extends State<PrepLessonPage> {
  late PrepLesson _lesson = widget.lesson;
  Timer? _poll;
  bool _busy = false;
  String? _error;
  final Set<int> _shown = {};

  @override
  void initState() {
    super.initState();
    if (_lesson.status == 'PENDING') {
      _write();
    } else if (_lesson.isWriting) {
      _schedule();
    }
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  void _take(Prep prep) {
    widget.onChanged?.call(prep);
    final found = prep.lessons.where((l) => l.id == _lesson.id);
    if (found.isEmpty || !mounted) return;
    setState(() => _lesson = found.first);
    if (_lesson.isWriting) _schedule();
  }

  void _schedule() {
    _poll?.cancel();
    _poll = Timer(widget.pollEvery, () async {
      try {
        _take(await widget.api.getPrep(widget.prepId));
      } catch (_) {
        if (mounted) _schedule();
      }
    });
  }

  Future<void> _write() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      _take(await widget.api.writeLesson(widget.prepId, _lesson.id));
    } catch (error) {
      if (mounted) setState(() => _error = prepErrorMessage(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _readInDepth([String? technologyId]) async {
    setState(() => _busy = true);
    try {
      final target = await widget.api.readInDepthTarget(widget.prepId, _lesson.id, technologyId: technologyId);
      if (!mounted) return;
      // A Learn plugin teaches it hands-on: open its lesson on the phone.
      if (target.pluginId != null) {
        final learn = LearnHomeController(LearnApi(widget.api));
        try {
          await openPluginLesson(context, learn, target.pluginId!, target.lessonId, name: target.name);
        } finally {
          learn.dispose();
        }
        return;
      }
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => TechnologyConceptsPage(api: widget.api, technologyId: target.technologyId ?? '', name: target.name)));
    } catch (error) {
      if (mounted) setState(() => _error = prepErrorMessage(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _mark() async {
    setState(() => _busy = true);
    try {
      _take(await widget.api.markLesson(widget.prepId, _lesson.id, learned: !_lesson.learned));
    } catch (error) {
      if (mounted) setState(() => _error = prepErrorMessage(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final c = _lesson.content;
    return Scaffold(
      appBar: AppBar(title: Text(_lesson.topic)),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 40),
        children: [
          Wrap(spacing: 6, runSpacing: 6, children: [
            Tag(_lesson.isNew ? 'New to you' : 'Refresh', color: _lesson.isNew ? LearnTone.warn : tone.muted),
            if (_lesson.learned) Tag('Learned', color: LearnTone.pass, icon: Icons.check),
          ]),
          const SizedBox(height: 8),
          Text(_lesson.why, style: TextStyle(fontSize: 13, color: tone.muted, height: 1.45)),
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text('Read in depth:', style: TextStyle(fontSize: 12.5, color: tone.muted)),
            if (_lesson.technologies.isEmpty)
              OutlinedButton(onPressed: _busy ? null : () => _readInDepth(), child: const Text('Read in depth'))
            else
              for (final (id, name) in _lesson.technologies) OutlinedButton(onPressed: _busy ? null : () => _readInDepth(id), child: Text(name)),
          ]),
          const SizedBox(height: 16),
          if (c != null) ..._content(context, c) else ..._notYet(context),
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(_error!, style: TextStyle(color: tone.fail, fontSize: 13, height: 1.4)),
          ],
          if (c != null) ...[
            const SizedBox(height: 24),
            OutlinedButton.icon(
              onPressed: () => openAssistant(
                context,
                widget.api,
                initial: "I'm learning ${_lesson.topic} for my interview. Explain it more simply, with another example.",
                page: 'Interview prep lesson',
                screen: 'Lesson: ${_lesson.topic}\n${c.summary}\nKey ideas: ${c.keyIdeas.map((k) => k.$1).join(', ')}',
              ),
              icon: const Icon(Icons.auto_awesome, size: 18),
              label: const Text('Ask about it'),
            ),
            const SizedBox(height: 10),
            FilledButton.icon(
              onPressed: _busy ? null : _mark,
              icon: Icon(_lesson.learned ? Icons.check_circle : Icons.check_circle_outline),
              label: Text(_lesson.learned ? 'Learned' : 'Mark as learned'),
            ),
          ],
        ],
      ),
    );
  }

  List<Widget> _notYet(BuildContext context) {
    final tone = LearnTone.of(context);
    if (_lesson.isWriting || _busy) {
      return [
        const LinearProgressIndicator(),
        const SizedBox(height: 10),
        Text('Writing this lesson. It takes about a minute; you can leave and come back.', style: TextStyle(fontSize: 13, color: tone.muted)),
      ];
    }
    return [
      Text(_lesson.status == 'FAILED' ? (_lesson.error ?? 'It could not be written.') : 'It covers: ${_lesson.covers}',
          style: TextStyle(fontSize: 13.5, color: tone.body, height: 1.5)),
      const SizedBox(height: 12),
      FilledButton(onPressed: _write, child: Text(_lesson.status == 'FAILED' ? 'Try again' : 'Write this lesson')),
    ];
  }

  List<Widget> _content(BuildContext context, PrepLessonContent c) {
    final tone = LearnTone.of(context);
    Widget para(String text) => Text(text, style: TextStyle(fontSize: 14, color: tone.body, height: 1.6));
    return [
      const SectionLabel('What it is'),
      para(c.summary),
      const SizedBox(height: 18),
      const SectionLabel('Why this job needs it'),
      para(c.whyItMatters),
      const SizedBox(height: 18),
      const SectionLabel('Key ideas'),
      for (final (title, explanation) in c.keyIdeas)
        Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: tone.card, border: Border.all(color: tone.line), borderRadius: BorderRadius.circular(12)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: tone.strong)),
            const SizedBox(height: 4),
            Text(explanation, style: TextStyle(fontSize: 13.5, color: tone.body, height: 1.5)),
          ]),
        ),
      const SizedBox(height: 10),
      SectionLabel('Example: ${c.exampleTitle}'),
      para(c.exampleExplanation),
      if (c.exampleCode.isNotEmpty) ...[
        const SizedBox(height: 8),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: tone.raised, borderRadius: BorderRadius.circular(10)),
          child: SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Text(c.exampleCode, style: TextStyle(fontFamily: 'monospace', fontSize: 12.5, color: tone.strong, height: 1.45)),
          ),
        ),
      ],
      const SizedBox(height: 18),
      const SectionLabel('In the interview'),
      para(c.inTheInterview),
      const SizedBox(height: 18),
      const SectionLabel('Your angle'),
      para(c.yourAngle),
      const SizedBox(height: 18),
      const SectionLabel('Pitfalls'),
      PrepPoints(c.pitfalls, icon: Icons.warning_amber_rounded, color: LearnTone.warn),
      const SizedBox(height: 18),
      const SectionLabel('Check yourself'),
      for (final (i, (question, answer)) in c.checkYourself.indexed)
        Container(
          margin: const EdgeInsets.only(bottom: 8),
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: tone.card, border: Border.all(color: tone.line), borderRadius: BorderRadius.circular(12)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(question, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: tone.strong)),
            if (_shown.contains(i))
              Padding(padding: const EdgeInsets.only(top: 6), child: Text(answer, style: TextStyle(fontSize: 13.5, color: tone.body, height: 1.5)))
            else
              TextButton(onPressed: () => setState(() => _shown.add(i)), child: const Text('Show the answer')),
          ]),
        ),
      if (c.learnMore.isNotEmpty) ...[
        const SizedBox(height: 18),
        const SectionLabel('Read more'),
        PrepPoints(c.learnMore),
      ],
    ];
  }
}
