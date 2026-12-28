import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../learn/play/learn_home_page.dart';
import '../learn/play/play_widgets.dart';
import '../learn/play/review_page.dart';
import '../learn/prep_practice_page.dart';
import '../logic/day_plan.dart';
import '../state/applications_controller.dart';
import '../state/auth_controller.dart';
import '../state/interview_prep_controller.dart';
import '../state/learn_hub.dart';
import '../state/nav_controller.dart';
import '../theme/theme.dart';
import '../widgets/op.dart';
import 'inbox_screen.dart';

/// Builds today's plan from what the phone holds: the applications, Learn's
/// day, the Review queue and the upcoming preps.
DayPlan currentDayPlan(BuildContext context) {
  final apps = Provider.of<ApplicationsController?>(context);
  final preps = Provider.of<InterviewPrepController?>(context);
  final learn = Provider.of<LearnHub?>(context)?.learn;
  return buildDayPlan(applications: apps?.items ?? const [], learn: learn?.today, review: learn?.dueReviews() ?? const [], preps: preps?.upcoming ?? const []);
}

/// Opens Start my day. The morning notification opens it with [play] false:
/// the list shows and waits for the user's Start; it never plays by itself.
Future<void> openStartMyDay(BuildContext context, {bool play = false}) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StartMyDayScreen(playOnOpen: play)));

/// Start my day on the phone: the 10-minute plan as a list that plays one
/// block after another (Needs you, Review, a weak answer, a short lesson).
/// Each block opens its own page; coming back marks it done and the next
/// one is ready. Skip moves on; nothing runs without a tap.
class StartMyDayScreen extends StatefulWidget {
  const StartMyDayScreen({this.playOnOpen = false, this.plan, super.key});

  /// Open the first block at once (the user pressed "Start my day").
  final bool playOnOpen;

  /// For tests: a fixed plan instead of [currentDayPlan].
  final DayPlan? plan;

  @override
  State<StartMyDayScreen> createState() => _StartMyDayScreenState();
}

enum _BlockState { waiting, done, skipped }

class _StartMyDayScreenState extends State<StartMyDayScreen> {
  DayPlan? _plan;
  final Map<String, _BlockState> _states = {};
  bool _playing = false;

  @override
  void initState() {
    super.initState();
    // After the frame: Today listens to Learn too, and is still under this page.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      final learn = context.read<LearnHub?>()?.learn;
      if (learn != null && learn.today == null && !learn.loading) learn.refresh();
      if (widget.playOnOpen) _play();
    });
  }

  /// Whether the plan stopped following what loads.
  bool _fixed = false;

  /// In build only: the plan is fixed once Learn has loaded (its cards and
  /// lesson are in it) or the user started, so blocks don't move under the
  /// finger while they work through them.
  DayPlan _resolve() {
    if (_fixed) return _shown;
    final learn = Provider.of<LearnHub?>(context)?.learn;
    _plan = widget.plan ?? currentDayPlan(context);
    final loaded = learn == null || (!learn.loading && (learn.today != null || learn.error != null));
    if (!_shown.isEmpty && loaded) _fixed = true;
    return _shown;
  }

  DayPlan get _shown => _plan ?? const DayPlan([]);

  int? get _current {
    final blocks = _shown.blocks;
    for (var i = 0; i < blocks.length; i++) {
      if ((_states[blocks[i].key] ?? _BlockState.waiting) == _BlockState.waiting) return i;
    }
    return null;
  }

  Future<void> _open(DayBlock block) async {
    final learn = context.read<LearnHub?>()?.learn;
    final api = context.read<AuthController?>()?.api;
    switch (block.kind) {
      case DayBlockKind.needsYou:
        await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const InboxScreen(standalone: true, initialFilter: InboxFilter.all)));
      case DayBlockKind.review:
        if (learn == null) return;
        await pushLearn<void>(context, (_) => ReviewSessionPage(controller: learn, cards: block.reviewCards));
        await learn.refresh();
      case DayBlockKind.weakAnswer:
        if (api == null || block.prepId == null || block.question == null) return;
        await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PrepPracticePage(api: api, prepId: block.prepId!, question: block.question!)));
      case DayBlockKind.lesson:
        if (learn == null || block.target == null) return;
        await openStep(context, learn, block.target!);
    }
  }

  Future<void> _play() async {
    final i = _current;
    if (i == null || _playing) return;
    final block = _shown.blocks[i];
    _fixed = true;
    setState(() => _playing = true);
    try {
      await _open(block);
    } finally {
      if (mounted) {
        setState(() {
          _playing = false;
          _states[block.key] = _BlockState.done;
        });
      }
    }
  }

  void _skip() {
    final i = _current;
    if (i == null) return;
    _fixed = true;
    setState(() => _states[_shown.blocks[i].key] = _BlockState.skipped);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(listenable: Listenable.merge([Provider.of<LearnHub?>(context)?.learn]), builder: (context, _) => _page(context));

  Widget _page(BuildContext context) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final plan = _resolve();
    final current = _current;
    final done = {for (var i = 0; i < plan.blocks.length; i++) if (_states[plan.blocks[i].key] == _BlockState.done) i};
    final finished = plan.blocks.isNotEmpty && current == null;

    return Scaffold(
      appBar: AppBar(title: Text('Your day · ${plan.minutes} min')),
      body: plan.isEmpty
          ? ListView(
              padding: pagePadding,
              children: [
                Text('Nothing waits for you today.', style: text.titleMedium),
                const SizedBox(height: 6),
                Text('No approvals, no cards due and no weak answers. Study a little if you like.', style: text.bodyMedium),
                const SizedBox(height: 16),
                OutlinedButton(
                  onPressed: () {
                    Provider.of<NavController?>(context, listen: false)?.openStudy();
                    Navigator.of(context).pop();
                  },
                  child: const Text('Open Study'),
                ),
              ],
            )
          : ListView(
              padding: pagePadding,
              children: [
                StepSegments(total: plan.blocks.length, current: current ?? plan.blocks.length, done: done),
                const SizedBox(height: 8),
                Text(
                  finished ? 'Done. ${done.length} of ${plan.blocks.length} blocks today.' : 'Block ${current! + 1} of ${plan.blocks.length}',
                  style: text.bodySmall,
                ),
                const SizedBox(height: 16),
                for (var i = 0; i < plan.blocks.length; i++)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 10),
                    child: _BlockCard(
                      number: i + 1,
                      block: plan.blocks[i],
                      state: _states[plan.blocks[i].key] ?? _BlockState.waiting,
                      current: i == current,
                    ),
                  ),
                const SizedBox(height: 8),
                if (finished) ...[
                  Text("That's today's ten minutes.", style: text.titleMedium),
                  const SizedBox(height: 4),
                  Text('Cards you missed come back tomorrow. Interviews are in the Interviews tab.', style: text.bodyMedium),
                  const SizedBox(height: 16),
                  FilledButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Back to Today')),
                ] else ...[
                  HighlightButton(
                    label: _states.isEmpty ? 'Start' : 'Next: ${plan.blocks[current!].title}',
                    icon: Icons.play_arrow_rounded,
                    onPressed: _playing ? null : _play,
                  ),
                  const SizedBox(height: 8),
                  TextButton(onPressed: _playing ? null : _skip, child: Text('Skip this block', style: TextStyle(color: c.textSecondary))),
                ],
              ],
            ),
    );
  }
}

class _BlockCard extends StatelessWidget {
  const _BlockCard({required this.number, required this.block, required this.state, required this.current});

  final int number;
  final DayBlock block;
  final _BlockState state;
  final bool current;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final needsYou = block.kind == DayBlockKind.needsYou;
    final mark = switch (state) {
      _BlockState.done => Icon(Icons.check_circle, color: c.success, size: 22, semanticLabel: 'Done'),
      _BlockState.skipped => Text('skipped', style: text.bodySmall),
      _BlockState.waiting => Text('${block.minutes} min', style: text.bodySmall),
    };
    return OpCard(
      tone: current ? (needsYou ? OpTone.needsYou : OpTone.focus) : OpTone.plain,
      padding: const EdgeInsets.all(14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 26,
            height: 26,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: needsYou ? c.highlight : c.primarySubtle, borderRadius: BorderRadius.circular(8)),
            child: Text('$number', style: TextStyle(fontFamily: fontDisplay, fontWeight: FontWeight.w700, color: needsYou ? c.onHighlight : c.primary)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(block.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: text.titleSmall),
                if (block.detail != null && block.detail!.isNotEmpty) Text(block.detail!, maxLines: 2, overflow: TextOverflow.ellipsis, style: text.bodySmall),
              ],
            ),
          ),
          const SizedBox(width: 8),
          mark,
        ],
      ),
    );
  }
}
