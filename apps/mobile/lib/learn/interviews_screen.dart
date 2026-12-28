import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../models/interview_prep.dart';
import '../models/practice_review.dart';
import '../services/api_client.dart';
import '../state/auth_controller.dart';
import '../state/interview_prep_controller.dart';
import '../theme/theme.dart';
import '../widgets/op.dart';
import 'assistant_page.dart';
import 'cheat_sheet_page.dart';
import 'interview_page.dart';
import 'live/live_practice_list_page.dart';
import 'mock_interview_page.dart';
import 'play/play_widgets.dart';
import 'prep_detail_page.dart';
import 'prep_list_page.dart';
import 'prep_widgets.dart';
import 'ui.dart';

/// The Interviews tab (the redesign's phone Interviews): the next interview
/// with its readiness and weak answers, the other upcoming ones, the ways to
/// practise from the phone, and every past practice in one list, including
/// the reviews of practice calls and rooms (read after they ended; the call
/// itself is heard on the desktop, and nothing about a question shows while
/// it runs).
class InterviewsScreen extends StatefulWidget {
  const InterviewsScreen({this.now, super.key});

  /// For tests.
  final DateTime? now;

  @override
  State<InterviewsScreen> createState() => _InterviewsScreenState();
}

class _InterviewsScreenState extends State<InterviewsScreen> {
  List<PastPractice>? _past;
  bool _loadingPast = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _loadPast());
  }

  Future<void> _loadPast() async {
    final api = context.read<AuthController>().api;
    if (api == null || _loadingPast) return;
    setState(() => _loadingPast = true);
    final preps = Provider.of<InterviewPrepController?>(context, listen: false)?.items ?? const <Prep>[];
    // Each list alone may fail (no connection): the others still show.
    Future<T> quiet<T>(Future<T> f, T fallback) async {
      try {
        return await f;
      } catch (_) {
        return fallback;
      }
    }

    final live = await quiet(api.listLivePractice(), const []);
    final calls = await quiet(api.listPracticeCalls(), const <PracticeSummary>[]);
    final rooms = await quiet(api.listPracticeRooms(), const <PracticeSummary>[]);
    if (!mounted) return;
    setState(() {
      _loadingPast = false;
      _past = mergePastPractice(
        mocks: [
          for (final p in preps)
            for (final m in p.mockInterviews)
              if (!m.isInProgress) PastPractice(kind: PastKind.mock, id: m.id, title: p.company ?? p.title, at: m.endedAt ?? m.startedAt, score10: m.overallScore, detail: '${m.answered} answered'),
        ],
        live: [
          for (final s in live) PastPractice(kind: PastKind.live, id: s.id, title: s.title, at: s.endedAt ?? s.createdAt ?? epochOf(), detail: '${s.exchanges} answered'),
        ],
        calls: calls,
        rooms: rooms,
      );
    });
  }

  static DateTime epochOf() => DateTime.fromMillisecondsSinceEpoch(0);

  Future<void> _refresh() async {
    await Future.wait([
      if (Provider.of<InterviewPrepController?>(context, listen: false) != null) context.read<InterviewPrepController>().refresh(),
      _loadPast(),
    ]);
  }

  Future<void> _openPast(ApiClient api, PastPractice p) async {
    switch (p.kind) {
      case PastKind.mock:
        await openMockInterview(context, p.id);
      case PastKind.live:
        await openLivePractice(context, api, p.id);
      case PastKind.call:
      case PastKind.room:
        await pushLearn<void>(context, (_) => PracticeReviewPage(api: api, kind: p.kind == PastKind.call ? PracticeKind.call : PracticeKind.room, id: p.id, title: p.title));
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = context.watch<AuthController>().api;
    final preps = Provider.of<InterviewPrepController?>(context);
    final upcoming = preps?.upcoming ?? const <Prep>[];
    final now = widget.now ?? DateTime.now();
    final text = Theme.of(context).textTheme;
    final o = OpColors.of(context);
    if (api == null) return const Scaffold(body: SizedBox.shrink());
    final next = upcoming.firstOrNull;
    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: ListView(
            physics: const AlwaysScrollableScrollPhysics(),
            padding: pagePadding,
            children: [
              PageHeader(title: 'Interviews', action: AskButton(onPressed: () => openAssistant(context, api, page: 'Interviews'))),
              if (next != null) _NextCard(prep: next, now: now) else _NoInterview(onAll: () => _pushPreps(api)),
              if (upcoming.length > 1) ...[
                const SizedBox(height: 16),
                const Eyebrow('Coming up'),
                const SizedBox(height: 8),
                for (final p in upcoming.skip(1))
                  Padding(padding: const EdgeInsets.only(bottom: 10), child: PrepTile(prep: p, onTap: () => openPrep(context, p.id), now: now)),
              ],
              const SizedBox(height: 8),
              LineRow(title: 'All interview preps', subtitle: 'Make one for any interview, with your CV and the job', end: Icon(Icons.chevron_right, color: o.textSecondary), onTap: () => _pushPreps(api)),
              const SizedBox(height: 20),
              const Eyebrow('Practise'),
              const SizedBox(height: 4),
              LineRow(
                title: 'Live practice',
                subtitle: 'Phone on the table: a friend asks, you answer, feedback after',
                end: Icon(Icons.chevron_right, color: o.textSecondary),
                onTap: () => pushLearn<void>(context, (_) => Scaffold(appBar: AppBar(title: const Text('Live practice')), body: LivePracticeListPage(api: api))),
              ),
              LineRow(
                title: 'Mock interview',
                subtitle: next == null ? 'Open a prep and start its mock interview' : 'With Offerpath AI, from ${next.company ?? 'your next interview'}\'s questions',
                end: Icon(Icons.chevron_right, color: o.textSecondary),
                onTap: () => next == null ? _pushPreps(api) : openPrep(context, next.id),
              ),
              LineRow(
                title: 'Practice by topic',
                subtitle: 'Spoken questions on a skill, with a readiness guide',
                end: Icon(Icons.chevron_right, color: o.textSecondary),
                last: true,
                onTap: () => pushLearn<void>(context, (_) => Scaffold(appBar: AppBar(title: const Text('Practice by topic')), body: InterviewPage(api: api))),
              ),
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text('A call with a friend on WhatsApp or Teams runs on your desktop; its review shows below once it ends.', style: text.bodySmall),
              ),
              const SizedBox(height: 20),
              const Eyebrow('Past practice'),
              const SizedBox(height: 4),
              if (_past == null)
                const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()))
              else if (_past!.isEmpty)
                Text('Nothing yet. Every mock interview, live practice, call and room shows here with its score.', style: text.bodySmall)
              else
                for (final (i, p) in _past!.take(20).indexed)
                  LineRow(
                    title: p.title,
                    subtitle: [p.kindLabel, MaterialLocalizations.of(context).formatShortDate(p.at.toLocal()), if (p.detail.isNotEmpty) p.detail].join(' · '),
                    end: p.score10 == null ? const EndLabel('no score') : ScoreChip(p.score10!),
                    last: i == _past!.length - 1,
                    onTap: () => _openPast(api, p),
                  ),
            ],
          ),
        ),
      ),
    );
  }

  void _pushPreps(ApiClient api) => pushLearn<void>(context, (_) => Scaffold(appBar: AppBar(title: const Text('Interview preps')), body: PrepListPage(api: api)));
}

class _NoInterview extends StatelessWidget {
  const _NoInterview({required this.onAll});

  final VoidCallback onAll;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return OpCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('No interview coming up', style: text.titleMedium),
        const SizedBox(height: 4),
        Text('Got a call? Record it on the application, or make a prep for any interview.', style: text.bodySmall),
        const SizedBox(height: 10),
        OutlinedButton(onPressed: onAll, child: const Text('Interview preps')),
      ]),
    );
  }
}

/// The next interview: when, readiness, the weakest answers to practise.
class _NextCard extends StatelessWidget {
  const _NextCard({required this.prep, required this.now});

  final Prep prep;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final o = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final at = prep.scheduledAt.toLocal();
    final time = MaterialLocalizations.of(context).formatTimeOfDay(TimeOfDay.fromDateTime(at), alwaysUse24HourFormat: MediaQuery.alwaysUse24HourFormatOf(context));
    final today = at.year == now.year && at.month == now.month && at.day == now.day;
    final ready = prepReadiness(prep);
    final weak = weakAnswers(prep);
    final unanswered = prep.questions.where((q) => !q.isAnswered).length;
    return OpCard(
      tone: today ? OpTone.needsYou : OpTone.focus,
      onTap: () => openPrep(context, prep.id),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Eyebrow('${today ? 'Today' : MaterialLocalizations.of(context).formatShortDate(at)} $time · ${prepCountdown(prep.scheduledAt, now: now)}', tone: today ? OpTone.needsYou : OpTone.focus),
          const SizedBox(height: 4),
          Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
            Expanded(child: Text(prep.company ?? prep.title, style: text.titleLarge?.copyWith(fontSize: 22))),
            if (ready != null) Text('Ready $ready%', style: text.bodyMedium?.copyWith(color: o.textPrimary)),
          ]),
          if (prep.role != null) Text(prep.role!, style: text.bodySmall),
          if (ready != null) ...[const SizedBox(height: 8), ProgressLine(ready / 100)],
          if (weak.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Eyebrow('Weak answers to practise'),
            for (final (i, q) in weak.take(3).indexed) LineRow(title: q.question, end: ScoreChip(q.score!), last: i == weak.take(3).length - 1, onTap: () => openPrep(context, prep.id)),
          ],
          const SizedBox(height: 10),
          Text(
            unanswered > 0 ? '$unanswered not answered yet. Answer first; the stronger answer opens after.' : 'Open the cheat sheet, the questions and Learn first.',
            style: text.bodySmall,
          ),
          const SizedBox(height: 10),
          FilledButton(onPressed: () => openPrep(context, prep.id), child: const Text('Open prep')),
          if (prep.isReady) ...[
            const SizedBox(height: 8),
            OutlinedButton.icon(onPressed: () => openCheatSheet(context, prep.id), icon: const Icon(Icons.sticky_note_2_outlined, size: 18), label: const Text('Cheat sheet')),
          ],
        ],
      ),
    );
  }
}

/// A practice call's or room's review, read only and only once it ended:
/// each question, the user's own answer first, then the grade and the fixes.
class PracticeReviewPage extends StatefulWidget {
  const PracticeReviewPage({required this.api, required this.kind, required this.id, this.title = '', super.key});

  final ApiClient api;
  final PracticeKind kind;
  final String id;
  final String title;

  @override
  State<PracticeReviewPage> createState() => _PracticeReviewPageState();
}

class _PracticeReviewPageState extends State<PracticeReviewPage> {
  late Future<PracticeReview> _review = widget.api.practiceReview(widget.kind, widget.id);

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final text = Theme.of(context).textTheme;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title.isEmpty ? (widget.kind == PracticeKind.call ? 'Practice call' : 'Practice room') : widget.title)),
      body: FutureBuilder<PracticeReview>(
        future: _review,
        builder: (context, snap) {
          if (snap.hasError) {
            return LearnErrorView(title: "Couldn't load the review", error: snap.error, onRetry: () => setState(() => _review = widget.api.practiceReview(widget.kind, widget.id)));
          }
          final review = snap.data;
          if (review == null) return const Center(child: CircularProgressIndicator());
          if (!review.ended) {
            return const LearnMessage(title: 'Still running', body: 'The review opens here once the call has ended.');
          }
          if (review.exchanges.isEmpty) return const LearnMessage(title: 'No questions', body: 'No question was heard in this practice.');
          return ListView(
            padding: pagePadding,
            children: [
              for (final (i, e) in review.exchanges.indexed) ...[
                OpCard(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Row(children: [
                      Expanded(child: Eyebrow('Question ${i + 1}${e.topic == null ? '' : ' · ${e.topic}'}')),
                      if (e.score != null) ScoreChip(e.score!),
                    ]),
                    const SizedBox(height: 6),
                    Text(e.question, style: text.titleSmall),
                    const SizedBox(height: 8),
                    Text('You said', style: text.labelMedium),
                    Text(e.answer.isEmpty ? 'Not answered.' : e.answer, style: text.bodyMedium),
                    for (final fix in e.corrections) ...[
                      const SizedBox(height: 8),
                      Text('~ “${fix.quote}”', style: text.bodySmall?.copyWith(color: LearnTone.warn)),
                      if (fix.problem.isNotEmpty) Text(fix.problem, style: text.bodySmall),
                      if (fix.better.isNotEmpty) Text('Better: ${fix.better}', style: text.bodySmall?.copyWith(color: LearnTone.pass)),
                    ],
                    for (final m in e.missed) Padding(padding: const EdgeInsets.only(top: 4), child: Text('✗ Not said: $m', style: text.bodySmall?.copyWith(color: tone.fail))),
                    if (e.improvedAnswer != null) ...[
                      const SizedBox(height: 8),
                      Text('A stronger answer', style: text.labelMedium),
                      Text(e.improvedAnswer!, style: text.bodySmall?.copyWith(color: tone.body)),
                    ],
                  ]),
                ),
                const SizedBox(height: 10),
              ],
            ],
          );
        },
      ),
    );
  }
}
