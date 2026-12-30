import 'package:flutter/material.dart';

import '../../models/playgrounds.dart';
import '../../state/learn_home_controller.dart';
import '../ui.dart';
import 'learn_progress_page.dart';
import 'play_step_page.dart';
import 'play_widgets.dart';
import 'plugin_page.dart';

/// Opens a step: loads the plugin's content (or the copy on the phone) and
/// pushes the step page.
Future<void> openStep(BuildContext context, LearnHomeController controller, StepTarget target, {bool passed = false}) async {
  final messenger = ScaffoldMessenger.of(context);
  try {
    final content = await controller.content(target.pluginId);
    if (!context.mounted) return;
    await pushLearn<void>(context, (_) => PlayStepPage(controller: controller, content: content, stepKey: target.key, passed: passed));
    await controller.refresh();
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(learnErrorMessage(e))));
  }
}

/// Opens a plugin lesson at its first step ("Read in depth" on a prep
/// lesson), or the plugin itself when no lesson is named.
Future<void> openPluginLesson(BuildContext context, LearnHomeController controller, String pluginId, String? lessonId, {String name = ''}) async {
  if (lessonId == null) {
    await pushLearn<void>(
      context,
      (_) => PluginPage(
        controller: controller,
        plugin: PluginSummary(pluginId: pluginId, title: name),
      ),
    );
    return;
  }
  final messenger = ScaffoldMessenger.of(context);
  try {
    final content = await controller.content(pluginId);
    final lesson = content.lesson(lessonId);
    if (!context.mounted) return;
    if (lesson == null || lesson.steps.isEmpty) {
      await pushLearn<void>(
        context,
        (_) => PluginPage(
          controller: controller,
          plugin: PluginSummary(pluginId: pluginId, title: content.title),
        ),
      );
      return;
    }
    await pushLearn<void>(context, (_) => PlayStepPage(controller: controller, content: content, stepKey: lesson.steps.first.key));
  } catch (e) {
    messenger.showSnackBar(SnackBar(content: Text(learnErrorMessage(e))));
  }
}

/// The phone's Learn home: Today's Learn card (minutes against the goal,
/// the streak with its free day, the routine), Continue, review, the
/// installed plugins and progress.
class LearnHomePage extends StatefulWidget {
  const LearnHomePage({required this.controller, this.onOpenReview, super.key});

  final LearnHomeController controller;
  final VoidCallback? onOpenReview;

  @override
  State<LearnHomePage> createState() => _LearnHomePageState();
}

class _LearnHomePageState extends State<LearnHomePage> {
  LearnHomeController get c => widget.controller;

  @override
  void initState() {
    super.initState();
    if (c.today == null && !c.loading) c.refresh();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: c,
      builder: (context, _) {
        final today = c.today;
        if (today == null) {
          if (c.error != null) return LearnErrorView(title: "Couldn't load Learn", error: c.error, onRetry: c.refresh);
          return const Center(child: CircularProgressIndicator());
        }
        return RefreshIndicator(
          onRefresh: c.refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
            children: [
              if (c.savedAt != null) OfflineNote(c.savedAt!),
              _TodayCard(today: today, onOpen: _open),
              const SizedBox(height: 12),
              _continue(today),
              if (c.dueReviews().isNotEmpty) ...[const SizedBox(height: 12), _reviewTile()],
              const SizedBox(height: 24),
              const SectionLabel('Your plugins'),
              if (today.plugins.isEmpty)
                Text('No plugins installed. Install one on your computer under Learn → Plugins.', style: TextStyle(color: LearnTone.of(context).muted, fontSize: 13.5))
              else
                for (final p in today.plugins) _PluginTile(plugin: p, onTap: () => _openPlugin(p)),
              const SizedBox(height: 12),
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.insights_outlined),
                title: const Text('Progress'),
                subtitle: Text('${today.stepsDone} of ${today.stepsTotal} steps · ${today.minutesThisWeek} min this week'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => pushLearn<void>(context, (_) => LearnProgressPage(today: today)),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _continue(LearnToday today) {
    // Where you stopped: the daily mission and reviews have their own lines.
    final entry = today.routine.where((e) => e.kind != 'review' && e.kind != 'mission').firstOrNull;
    final target = entry?.target ?? today.plugins.map((p) => p.next).whereType<StepTarget>().firstOrNull;
    if (target == null) return const SizedBox.shrink();
    return FilledButton.icon(
      onPressed: () => _open(RoutineEntry(kind: 'continue', key: target.key, title: '', minutes: 0, target: target)),
      icon: const Icon(Icons.play_arrow),
      label: Text(entry == null ? 'Continue' : 'Continue: ${entry.title}', overflow: TextOverflow.ellipsis),
    );
  }

  Widget _reviewTile() {
    final due = c.dueReviews();
    final n = due.length;
    return LearnPanel(
      padding: EdgeInsets.zero,
      child: Material(
        type: MaterialType.transparency,
        child: ListTile(
          leading: const Icon(Icons.replay, color: LearnTone.warn),
          title: Text('$n to review today'),
          subtitle: Text(due.map((r) => r.title).take(3).join(' · '), maxLines: 2, overflow: TextOverflow.ellipsis),
          trailing: const Icon(Icons.chevron_right),
          onTap: widget.onOpenReview,
        ),
      ),
    );
  }

  void _open(RoutineEntry entry) {
    if (entry.kind == 'review') {
      widget.onOpenReview?.call();
      return;
    }
    openStep(context, c, entry.target);
  }

  Future<void> _openPlugin(PluginSummary p) async {
    await pushLearn<void>(context, (_) => PluginPage(controller: c, plugin: p));
    await c.refresh();
  }
}

class _TodayCard extends StatelessWidget {
  const _TodayCard({required this.today, required this.onOpen});

  final LearnToday today;
  final ValueChanged<RoutineEntry> onOpen;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return LearnPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            "TODAY'S LEARN",
            style: TextStyle(fontSize: 11, letterSpacing: 0.8, fontWeight: FontWeight.w700, color: tone.muted),
          ),
          const SizedBox(height: 10),
          GoalBar(minutes: today.today.minutes, goal: today.goalMinutes),
          const SizedBox(height: 8),
          Text(streakText(today.streak), style: TextStyle(fontSize: 13, color: tone.body)),
          if (today.goalLabel.isNotEmpty) ...[const SizedBox(height: 4), Text('Goal: ${today.goalLabel}', style: TextStyle(fontSize: 13, color: tone.body))],
          const SizedBox(height: 12),
          if (today.routine.isEmpty)
            Text(today.streak.metToday ? "Today's goal is met. Stopping here is fine." : 'Nothing planned. Open a plugin below.', style: TextStyle(fontSize: 13.5, color: tone.muted))
          else
            for (final e in today.routine) _RoutineRow(entry: e, onTap: () => onOpen(e)),
        ],
      ),
    );
  }
}

class _RoutineRow extends StatelessWidget {
  const _RoutineRow({required this.entry, required this.onTap});

  final RoutineEntry entry;
  final VoidCallback onTap;

  static IconData _icon(String kind) => switch (kind) {
    'mission' => Icons.flag_outlined,
    'continue' => Icons.play_arrow,
    'review' => Icons.replay,
    'interview' => Icons.star_outline,
    'focus' => Icons.trending_up,
    _ => Icons.arrow_forward,
  };

  static String _label(String kind) => switch (kind) {
    'mission' => 'Daily mission',
    'continue' => 'Continue',
    'review' => 'Review',
    'interview' => 'For your interview',
    'focus' => 'Your matches ask for it',
    _ => 'Next',
  };

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(_icon(entry.kind), size: 18, color: entry.kind == 'review' ? LearnTone.warn : tone.accent),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _label(entry.kind),
                    style: TextStyle(fontSize: 11.5, color: tone.muted, fontWeight: FontWeight.w600),
                  ),
                  Text(entry.title, style: TextStyle(fontSize: 14, color: tone.strong, height: 1.35)),
                  if (entry.detail != null) Text(entry.detail!, style: TextStyle(fontSize: 12.5, color: tone.muted)),
                ],
              ),
            ),
            const SizedBox(width: 8),
            Text('~${entry.minutes} min', style: TextStyle(fontSize: 12.5, color: tone.muted)),
          ],
        ),
      ),
    );
  }
}

class _PluginTile extends StatelessWidget {
  const _PluginTile({required this.plugin, required this.onTap});

  final PluginSummary plugin;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: LearnPanel(
        padding: EdgeInsets.zero,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(14),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        plugin.title,
                        style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: tone.strong),
                      ),
                    ),
                    Text('${plugin.done} / ${plugin.total}', style: TextStyle(fontSize: 12.5, color: tone.muted)),
                  ],
                ),
                if (plugin.summary.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    plugin.summary,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 12.5, color: tone.muted, height: 1.4),
                  ),
                ],
                const SizedBox(height: 10),
                ClipRRect(
                  borderRadius: BorderRadius.circular(3),
                  child: LinearProgressIndicator(value: plugin.percent / 100, minHeight: 4, backgroundColor: tone.line),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
