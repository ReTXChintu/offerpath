import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../learn/assistant_page.dart';
import '../learn/cheat_sheet_page.dart';
import '../learn/prep_detail_page.dart';
import '../logic/day_plan.dart';
import '../logic/labels.dart';
import '../models/application.dart';
import '../models/interview_prep.dart';
import '../models/playgrounds.dart';
import '../state/agent_controller.dart';
import '../state/applications_controller.dart';
import '../state/auth_controller.dart';
import '../state/connection_controller.dart';
import '../state/interview_prep_controller.dart';
import '../state/learn_hub.dart';
import '../state/queue_controller.dart';
import '../theme/theme.dart';
import '../widgets/employers_card.dart';
import '../widgets/op.dart';
import 'desktop_screen.dart';
import 'start_my_day_screen.dart';

/// The Today tab (the redesign's phone Today): the employers waiting for an
/// answer, the day's 10-minute plan with
/// "Start my day", the next interview, the streak and today's applications,
/// and one line about the desktop's agent. Everything else is a tap away in
/// Study, Interviews, Inbox and More.
class HomeScreen extends StatefulWidget {
  const HomeScreen({this.now, super.key});

  /// For tests.
  final DateTime? now;

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  final _employers = GlobalKey<EmployersCardState>();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final learn = context.read<LearnHub?>()?.learn;
      if (learn != null && learn.today == null && !learn.loading) learn.refresh();
    });
  }

  Future<void> _refresh() async {
    await Future.wait([
      context.read<ApplicationsController>().refresh(),
      ?_employers.currentState?.reload(),
      if (Provider.of<InterviewPrepController?>(context, listen: false) != null) context.read<InterviewPrepController>().refresh(),
      if (Provider.of<LearnHub?>(context, listen: false)?.learn != null) context.read<LearnHub>().learn!.refresh(),
      if (Provider.of<AgentController?>(context, listen: false) != null) context.read<AgentController>().refreshStatus(),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final now = widget.now ?? DateTime.now();
    final local = MaterialLocalizations.of(context);
    final overline = '${local.formatMediumDate(now)} · ${local.formatTimeOfDay(TimeOfDay.fromDateTime(now), alwaysUse24HourFormat: MediaQuery.alwaysUse24HourFormatOf(context))}';
    // Rebuild when Learn's day loads (Start my day's review and lesson).
    final learn = Provider.of<LearnHub?>(context)?.learn;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ListenableBuilder(
          listenable: Listenable.merge([?learn]),
          builder: (context, _) => RefreshIndicator(
            onRefresh: _refresh,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: pagePadding,
              children: [
                PageHeader(
                  overline: overline,
                  title: 'Today',
                  action: AskButton(onPressed: () {
                    final api = context.read<AuthController>().api;
                    if (api != null) openAssistant(context, api, page: 'Today');
                  }),
                ),
                EmployersCard(key: _employers, now: now),
                const _DayCard(),
                const SizedBox(height: 12),
                _NextInterview(now: now),
                Row(children: [
                  Expanded(child: _StreakTile(learnToday: learn?.today)),
                  const SizedBox(width: 10),
                  Expanded(child: _AppliedTile(now: now)),
                ]),
                const SizedBox(height: 10),
                const _AgentLine(),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// "Your day · 10 min": the plan's blocks, numbered, and the gold button.
/// It listens to Learn itself, so its Review count follows the queue.
class _DayCard extends StatelessWidget {
  const _DayCard();

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: Listenable.merge([Provider.of<LearnHub?>(context)?.learn]), builder: (context, _) => _card(context));

  Widget _card(BuildContext context) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final plan = currentDayPlan(context);
    return OpCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(children: [
            Expanded(child: Text(plan.isEmpty ? 'Your day' : 'Your day · ${plan.minutes} min', style: text.titleLarge?.copyWith(fontSize: 19))),
            Text('phone version', style: text.bodySmall?.copyWith(fontSize: 12)),
          ]),
          const SizedBox(height: 10),
          if (plan.isEmpty)
            Text('Nothing waits for you right now. Study opens the next lesson.', style: text.bodyMedium)
          else
            for (final (i, b) in plan.blocks.indexed)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Row(children: [
                  SizedBox(
                    width: 22,
                    child: Text(
                      '${i + 1}',
                      // Gold marks "needs you": in light it's ink, never gold text.
                      style: TextStyle(fontFamily: fontDisplay, fontWeight: FontWeight.w700, color: b.kind == DayBlockKind.needsYou ? c.needsYouText : c.primary),
                    ),
                  ),
                  Expanded(child: Text(b.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: text.bodyMedium?.copyWith(color: c.textPrimary, fontSize: 14))),
                  Text('${b.minutes} min', style: text.bodySmall),
                ]),
              ),
          const SizedBox(height: 12),
          HighlightButton(label: 'Start my day', onPressed: plan.isEmpty ? null : () => openStartMyDay(context, play: true)),
        ],
      ),
    );
  }
}

/// The next interview: when, readiness and weak answers, opens its prep.
class _NextInterview extends StatelessWidget {
  const _NextInterview({required this.now});

  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final preps = Provider.of<InterviewPrepController?>(context);
    final next = preps?.upcoming.firstOrNull;
    if (next == null) return const SizedBox.shrink();
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final at = next.scheduledAt.toLocal();
    final today = at.year == now.year && at.month == now.month && at.day == now.day;
    final time = MaterialLocalizations.of(context).formatTimeOfDay(TimeOfDay.fromDateTime(at), alwaysUse24HourFormat: MediaQuery.alwaysUse24HourFormatOf(context));
    final when = today ? 'Interview today · $time' : 'Interview ${prepCountdown(next.scheduledAt, now: now)} · $time';
    final ready = prepReadiness(next);
    final weak = weakAnswers(next).length;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: OpCard(
        tone: today ? OpTone.needsYou : OpTone.plain,
        onTap: () => openPrep(context, next.id),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Eyebrow(when, tone: today ? OpTone.needsYou : OpTone.focus),
            const SizedBox(height: 6),
            Text(next.company ?? next.title, style: text.titleMedium?.copyWith(fontSize: 17)),
            const SizedBox(height: 2),
            Text(
              [if (ready != null) 'Readiness $ready%', if (weak > 0) '$weak weak ${weak == 1 ? 'answer' : 'answers'} to practise'].join(' · ').ifEmpty(next.title),
              style: text.bodySmall,
            ),
            if (ready != null) ...[const SizedBox(height: 8), ProgressLine(ready / 100)],
            const SizedBox(height: 8),
            Wrap(
              spacing: 16,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text('Open prep', style: text.labelLarge?.copyWith(color: c.link, fontSize: 14)),
                if (next.isReady) OutlinedButton.icon(onPressed: () => openCheatSheet(context, next.id), icon: const Icon(Icons.sticky_note_2_outlined, size: 18), label: const Text('Cheat sheet')),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

extension on String {
  String ifEmpty(String other) => isEmpty ? other : this;
}

class _StreakTile extends StatelessWidget {
  const _StreakTile({required this.learnToday});

  final LearnToday? learnToday;

  @override
  Widget build(BuildContext context) {
    final t = learnToday;
    if (t == null) return const MetricTile(value: '–', label: 'streak');
    final days = t.streak.current;
    return MetricTile(value: days == 1 ? '1 day' : '$days days', label: 'streak · ${t.today.minutes}/${t.goalMinutes} min');
  }
}

/// Applications sent today (the desktop's daily cap is its own setting).
int appliedToday(Iterable<ApplicationListItem> items, DateTime now) => items.where((i) {
      final at = i.application.appliedAt?.toLocal();
      return at != null && at.year == now.year && at.month == now.month && at.day == now.day;
    }).length;

class _AppliedTile extends StatelessWidget {
  const _AppliedTile({required this.now});

  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final apps = context.watch<ApplicationsController>();
    return MetricTile(value: '${appliedToday(apps.items, now)}', label: 'applied today');
  }
}

/// One line about the desktop's agent; opens "Your desktop" in More.
class _AgentLine extends StatelessWidget {
  const _AgentLine();

  @override
  Widget build(BuildContext context) {
    final connection = context.watch<ConnectionController>();
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final status = connection.agentStatus;
    final String label;
    final Color dot;
    String? end;
    if (!connection.desktopReachable) {
      label = 'Desktop offline. Learning works; the hunt waits.';
      dot = c.textMuted;
    } else if (status == null) {
      label = 'Checking your desktop…';
      dot = c.textMuted;
    } else {
      final busy = agentBusy(status.state);
      label = busy && status.runKind != null ? '${agentStateLabel(status.state)} · ${runKindLabel(status.runKind!)}' : agentStateLabel(status.state);
      dot = busy ? c.success : c.textSecondary;
      final queued = Provider.of<QueueController?>(context)?.count ?? status.queued;
      if (queued > 0) end = '$queued queued';
    }
    return OpCard(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const DesktopScreen())),
      child: Row(children: [
        Container(width: 8, height: 8, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
        const SizedBox(width: 10),
        Expanded(child: Text(label, style: text.bodySmall?.copyWith(color: c.textPrimary))),
        if (end != null) Text(end, style: text.bodySmall),
        Icon(Icons.chevron_right, color: c.textSecondary, size: 20),
      ]),
    );
  }
}

/// Dated interviews from a few hours ago on, soonest first.
List<(ApplicationListItem, Interview)> upcomingInterviews(Iterable<ApplicationListItem> items, {DateTime? now}) {
  final cutoff = (now ?? DateTime.now()).subtract(const Duration(hours: 3));
  final list = [
    for (final item in items)
      if (item.application.status == 'INTERVIEW' || item.application.status == 'OFFER')
        for (final i in item.application.interviews)
          if (i.scheduledAt != null && !i.scheduledAt!.isBefore(cutoff)) (item, i),
  ];
  list.sort((a, b) => a.$2.scheduledAt!.compareTo(b.$2.scheduledAt!));
  return list;
}
