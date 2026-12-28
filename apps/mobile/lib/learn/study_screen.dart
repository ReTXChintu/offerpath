import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../logic/review.dart';
import '../logic/study.dart';
import '../models/playgrounds.dart';
import '../state/learn_hub.dart';
import '../state/learn_home_controller.dart';
import '../theme/theme.dart';
import '../widgets/op.dart';
import 'assistant_page.dart';
import 'play/explain_back_page.dart';
import 'play/learn_home_page.dart';
import 'play/learn_progress_page.dart';
import 'play/play_widgets.dart';
import 'play/plugin_page.dart';
import 'play/review_page.dart';
import 'ui.dart';

/// The Study tab (the redesign's phone Study): Review cards and Explain it
/// back side by side, the lesson to keep reading, the track for the next
/// interview, the plugins' interview questions and the installed plugins.
/// It replaces the old Learn tab's eight sub-tabs; interview prep and
/// practice moved to the Interviews tab, and the classic routine, recall and
/// reading are gone. Code steps are read and predicted here and passed on
/// the desktop or the web (docs/learn.md).
class StudyScreen extends StatelessWidget {
  const StudyScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final learn = context.watch<LearnHub>().learn;
    if (learn == null) return const Scaffold(body: SizedBox.shrink());
    return LearnDark(child: _Study(controller: learn));
  }
}

class _Study extends StatefulWidget {
  const _Study({required this.controller});

  final LearnHomeController controller;

  @override
  State<_Study> createState() => _StudyState();
}

class _StudyState extends State<_Study> {
  LearnHomeController get c => widget.controller;
  bool _finding = false;

  @override
  void initState() {
    super.initState();
    if (c.today == null && !c.loading) c.refresh();
  }

  @override
  void didUpdateWidget(_Study old) {
    super.didUpdateWidget(old);
    if (!identical(old.controller, c) && c.today == null && !c.loading) c.refresh();
  }

  Future<void> _review() async {
    await pushLearn<void>(context, (_) => Scaffold(appBar: AppBar(title: const Text('Review')), body: ReviewPage(controller: c)));
    await c.refresh();
  }

  /// "6 cards · 6 min · offline": the one Review queue, every source.
  String _reviewLine(int due) {
    if (c.review == null) return c.reviewError != null && !c.loading ? "Couldn't load it · tap to try again" : 'Loading…';
    if (due == 0) return 'Nothing due · come back tomorrow';
    return '$due ${due == 1 ? 'card' : 'cards'} · ${due * reviewMinutesPerCard} min · offline';
  }

  Future<void> _explain(LearnToday today) async {
    if (_finding) return;
    setState(() => _finding = true);
    final messenger = ScaffoldMessenger.of(context);
    try {
      final contents = <String, PluginContent>{};
      for (final id in {for (final t in explainCandidates(today)) t.pluginId}) {
        try {
          contents[id] = await c.content(id);
        } catch (_) {
          // Not on the phone and no connection: skip that plugin.
        }
      }
      final pick = pickExplainStep(today, contents);
      if (!mounted) return;
      if (pick == null) {
        messenger.showSnackBar(const SnackBar(content: Text('No idea to explain yet. Read a lesson first, then say it back.')));
        return;
      }
      final (content, lesson, step) = pick;
      await pushLearn<void>(context, (_) => ExplainBackPage(api: c.api, pluginId: content.pluginId, step: step, pluginTitle: content.title, lessonTitle: lesson.title));
    } finally {
      if (mounted) setState(() => _finding = false);
    }
  }

  Future<void> _openPlugin(PluginSummary p) async {
    await pushLearn<void>(context, (_) => PluginPage(controller: c, plugin: p));
    await c.refresh();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: c,
      builder: (context, _) {
        final today = c.today;
        return Scaffold(
          body: SafeArea(
            bottom: false,
            child: today == null
                ? (c.error != null ? LearnErrorView(title: "Couldn't load Study", error: c.error, onRetry: c.refresh) : const Center(child: CircularProgressIndicator()))
                : RefreshIndicator(onRefresh: c.refresh, child: _body(context, today)),
          ),
        );
      },
    );
  }

  Widget _body(BuildContext context, LearnToday today) {
    final o = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final cont = today.routine.where((e) => e.kind != 'review' && e.kind != 'mission').firstOrNull;
    final contTarget = cont?.target ?? today.plugins.map((p) => p.next).whereType<StepTarget>().firstOrNull;
    final contPlugin = contTarget == null ? null : today.plugin(contTarget.pluginId);
    final contTitle = [?contPlugin?.title, if (cont != null && cont.title.isNotEmpty) cont.title].join(' · ');
    final mission = today.routine.where((e) => e.kind == 'mission').firstOrNull;
    final streak = today.streak.current;
    final due = c.dueReviews().length;
    return ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: pagePadding,
      children: [
        PageHeader(
          title: 'Study',
          trailing: '${today.today.minutes} / ${today.goalMinutes} min · ${streak == 1 ? '1-day' : '$streak-day'} streak',
          action: AskButton(onPressed: () => openAssistant(context, c.api.api, page: 'Study')),
        ),
        if (c.savedAt != null) OfflineNote(c.savedAt!),
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: _Tile(
                icon: Icons.replay,
                title: 'Review',
                subtitle: _reviewLine(due),
                focus: due > 0,
                onTap: _review,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _Tile(
                icon: Icons.mic_none,
                title: 'Explain it back',
                subtitle: _finding ? 'Finding an idea…' : '1 idea · 3 min · voice',
                onTap: () => _explain(today),
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        if (mission != null) ...[
          OpCard(
            onTap: () => openStep(context, c, mission.target),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Eyebrow("Today's mission", tone: OpTone.focus),
              const SizedBox(height: 6),
              Text(mission.title, style: text.titleMedium),
              Text('Read it and predict here; solve it on your desktop or the web.', style: text.bodySmall),
            ]),
          ),
          const SizedBox(height: 12),
        ],
        if (contTarget != null) ...[
          OpCard(
            onTap: () => openStep(context, c, contTarget),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Eyebrow('Keep reading', tone: OpTone.focus),
              const SizedBox(height: 6),
              Text(contTitle.isEmpty ? 'Next step' : contTitle, style: text.titleMedium),
              const SizedBox(height: 2),
              Text('Read the idea and do the quiz here. The coding step waits for your desktop or the web.', style: text.bodySmall),
              if (contPlugin != null) ...[const SizedBox(height: 10), ProgressLine(contPlugin.percent / 100)],
            ]),
          ),
          const SizedBox(height: 12),
        ],
        if (today.goalLabel.isNotEmpty && today.readiness.isNotEmpty) ...[
          OpCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Eyebrow('Track · ${today.goalLabel}', tone: OpTone.needsYou),
              const SizedBox(height: 6),
              for (final (i, r) in today.readiness.indexed)
                LineRow(
                  title: r.skill,
                  last: i == today.readiness.length - 1,
                  end: EndLabel(
                    !r.covered ? 'no lesson yet' : (r.percent >= 100 ? 'done' : '${r.percent}%'),
                    color: r.covered && r.percent >= 100 ? o.success : null,
                  ),
                ),
            ]),
          ),
          const SizedBox(height: 12),
        ],
        OpCard(
          onTap: today.plugins.isEmpty ? null : () => pushLearn<void>(context, (_) => InterviewQuestionsPage(controller: c, plugins: today.plugins)),
          child: Row(children: [
            Icon(Icons.record_voice_over_outlined, color: o.primary),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Interview questions', style: text.titleSmall),
                Text('Each plugin\'s questions with model answers, to practise aloud', style: text.bodySmall),
              ]),
            ),
            Icon(Icons.chevron_right, color: o.textSecondary),
          ]),
        ),
        const SizedBox(height: 20),
        const Eyebrow('Plugins'),
        const SizedBox(height: 4),
        if (today.plugins.isEmpty)
          Text('No plugins installed. Install one on your computer under Learn → Plugins.', style: text.bodySmall)
        else
          for (final (i, p) in today.plugins.indexed)
            LineRow(title: p.title, end: EndLabel('${p.percent}%'), last: i == today.plugins.length - 1, onTap: () => _openPlugin(p)),
        const SizedBox(height: 12),
        LineRow(
          title: 'Progress',
          subtitle: '${today.stepsDone} of ${today.stepsTotal} steps · ${today.minutesThisWeek} min this week',
          end: Icon(Icons.chevron_right, color: o.textSecondary),
          last: true,
          onTap: () => pushLearn<void>(context, (_) => LearnProgressPage(today: today)),
        ),
      ],
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile({required this.icon, required this.title, required this.subtitle, required this.onTap, this.focus = false});

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  final bool focus;

  @override
  Widget build(BuildContext context) {
    final o = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    return OpCard(
      tone: focus ? OpTone.focus : OpTone.plain,
      onTap: onTap,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 88),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, color: focus ? o.primary : o.textSecondary, size: 22),
          const SizedBox(height: 6),
          Text(title, style: text.titleSmall),
          Text(subtitle, style: text.bodySmall),
        ]),
      ),
    );
  }
}

/// Every installed plugin's interview questions, one plugin per tab.
class InterviewQuestionsPage extends StatelessWidget {
  const InterviewQuestionsPage({required this.controller, required this.plugins, super.key});

  final LearnHomeController controller;
  final List<PluginSummary> plugins;

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: plugins.length,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Interview questions'),
          bottom: TabBar(isScrollable: true, tabAlignment: TabAlignment.start, tabs: [for (final p in plugins) Tab(text: p.title)]),
        ),
        body: TabBarView(
          children: [
            for (final p in plugins)
              FutureBuilder<PluginContent>(
                future: controller.content(p.pluginId),
                builder: (context, snap) {
                  if (snap.hasError) return LearnErrorView(title: "Couldn't load the questions", error: snap.error, onRetry: () {});
                  if (!snap.hasData) return const Center(child: CircularProgressIndicator());
                  return InterviewQuestionsList(api: controller.api.api, content: snap.data!);
                },
              ),
          ],
        ),
      ),
    );
  }
}
