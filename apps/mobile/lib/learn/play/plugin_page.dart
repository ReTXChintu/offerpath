import 'package:flutter/material.dart';

import '../../models/json.dart';
import '../../models/playgrounds.dart';
import '../../services/api_client.dart';
import '../../state/learn_home_controller.dart';
import '../assistant_page.dart';
import '../simple_markdown.dart';
import '../ui.dart';
import 'learn_home_page.dart';
import 'tutor_policy.dart';

/// One plugin on the phone: its lessons and steps (done or not), and its
/// interview questions with model answers.
class PluginPage extends StatefulWidget {
  const PluginPage({required this.controller, required this.plugin, super.key});

  final LearnHomeController controller;
  final PluginSummary plugin;

  @override
  State<PluginPage> createState() => _PluginPageState();
}

class _PluginPageState extends State<PluginPage> {
  PluginContent? _content;
  Set<String> _passed = {};
  Set<String> _started = {};
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final content = await widget.controller.content(widget.plugin.pluginId);
      if (!mounted) return;
      setState(() {
        _content = content;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e);
      return;
    }
    try {
      final rows = mapList(await widget.controller.api.api.get('/playgrounds/${Uri.encodeComponent(widget.plugin.pluginId)}/progress'));
      if (!mounted) return;
      setState(() {
        _passed = {
          for (final r in rows)
            if (r['status'] == 'PASSED') str(r['stepId']),
        };
        _started = {for (final r in rows) str(r['stepId'])};
      });
    } on ApiException {
      // Offline: the lessons still open; done marks come back with the connection.
    }
  }

  Future<void> _openStep(PlayStep step, PlayLesson lesson) async {
    await openStep(
      context,
      widget.controller,
      StepTarget(pluginId: widget.plugin.pluginId, lessonId: lesson.id, stepId: step.id),
      passed: _passed.contains(step.key),
    );
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    final content = _content;
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: Text(widget.plugin.title),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Lessons'),
              Tab(text: 'Interview questions'),
            ],
          ),
        ),
        body: content == null
            ? (_error != null ? LearnErrorView(title: "Couldn't open this plugin", error: _error, onRetry: _load) : const Center(child: CircularProgressIndicator()))
            : TabBarView(
                children: [
                  _lessons(content),
                  InterviewQuestionsList(api: widget.controller.api.api, content: content),
                ],
              ),
      ),
    );
  }

  Widget _lessons(PluginContent content) {
    final tone = LearnTone.of(context);
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
      children: [
        if (widget.plugin.phone == 'none')
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text('This plugin is made for the computer. You can read it here.', style: TextStyle(color: tone.muted, fontSize: 13)),
          ),
        for (final lesson in content.lessons)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: LearnPanel(
              padding: const EdgeInsets.fromLTRB(14, 12, 14, 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          lesson.title,
                          style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: tone.strong),
                        ),
                      ),
                      Text('${lesson.steps.where((s) => _passed.contains(s.key)).length} / ${lesson.steps.length}', style: TextStyle(fontSize: 12.5, color: tone.muted)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  for (final step in lesson.steps)
                    InkWell(
                      onTap: () => _openStep(step, lesson),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Row(
                          children: [
                            Icon(
                              _passed.contains(step.key)
                                  ? Icons.check_circle
                                  : _started.contains(step.key)
                                  ? Icons.timelapse
                                  : Icons.radio_button_unchecked,
                              size: 18,
                              color: _passed.contains(step.key) ? LearnTone.pass : tone.muted,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(step.title, style: TextStyle(fontSize: 14, color: tone.body)),
                            ),
                            if (step.needsDesk) Icon(Icons.desktop_windows_outlined, size: 15, color: tone.muted),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
          ),
      ],
    );
  }
}

/// A plugin's interview questions: tap one to read the model answer, and ask
/// the tutor about it.
class InterviewQuestionsList extends StatelessWidget {
  const InterviewQuestionsList({required this.api, required this.content, super.key});

  final ApiClient api;
  final PluginContent content;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    if (content.questions.isEmpty) {
      return const LearnMessage(title: 'No interview questions', body: 'This plugin has no interview questions yet.');
    }
    String? group;
    final children = <Widget>[];
    for (final q in content.questions) {
      if (q.group != null && q.group != group) {
        group = q.group;
        children.add(Padding(padding: const EdgeInsets.only(top: 12), child: SectionLabel(group!)));
      }
      children.add(
        Theme(
          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
          child: ExpansionTile(
            tilePadding: EdgeInsets.zero,
            childrenPadding: const EdgeInsets.only(bottom: 12),
            expandedCrossAxisAlignment: CrossAxisAlignment.start,
            title: Text(
              q.question,
              style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: tone.strong),
            ),
            children: [
              SimpleMarkdown(q.answer, fontSize: 14, color: tone.body),
              TextButton.icon(
                onPressed: () => openAssistant(
                  context,
                  api,
                  initial: 'Quiz me on this interview question, one question at a time.',
                  page: lessonAssistantPage,
                  screen: 'Plugin: ${content.title}. Interview question: ${q.question}\nModel answer: ${q.answer}',
                ),
                icon: const Icon(Icons.auto_awesome, size: 18),
                label: const Text('Practise with the tutor'),
              ),
            ],
          ),
        ),
      );
    }
    return ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 32), children: children);
  }
}
