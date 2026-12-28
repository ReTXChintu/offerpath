import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../learn/assistant_page.dart';
import '../logic/labels.dart';
import '../models/app_notification.dart';
import '../models/application.dart';
import '../models/envelope.dart';
import '../state/applications_controller.dart';
import '../state/auth_controller.dart';
import '../state/connection_controller.dart';
import '../state/nav_controller.dart';
import '../state/notifications_controller.dart';
import '../theme/theme.dart';
import '../util/format.dart';
import '../widgets/common.dart';
import '../widgets/op.dart';
import '../widgets/question_form.dart';
import 'application_detail_screen.dart';
import 'shell_screen.dart';

/// What the Inbox holds right now, from the synced applications.
class InboxCounts {
  const InboxCounts({required this.approvals, required this.questions, required this.manual});

  factory InboxCounts.from(Iterable<ApplicationListItem> items) => InboxCounts(
        approvals: inboxApprovals(items).toList(),
        questions: items.where((i) => i.application.status == 'WAITING_FOR_USER' && i.application.pendingQuestions.isNotEmpty).toList(),
        manual: items.where((i) => i.application.status == 'MANUAL_ACTION_REQUIRED' || (i.application.status == 'WAITING_FOR_USER' && i.application.pendingQuestions.isEmpty)).toList(),
      );

  final List<ApplicationListItem> approvals;
  final List<ApplicationListItem> questions;
  final List<ApplicationListItem> manual;

  /// What waits for the user's action (the tab's gold badge).
  int get needsYou => approvals.length + questions.length + manual.length;
}

/// Applications waiting for approval, best match first, then oldest first.
Iterable<ApplicationListItem> inboxApprovals(Iterable<ApplicationListItem> items) {
  final list = items.where((i) => i.application.status == 'READY_FOR_REVIEW').toList();
  list.sort((a, b) {
    final byScore = (b.analysis?.matchScore ?? 0).compareTo(a.analysis?.matchScore ?? 0);
    return byScore != 0 ? byScore : a.application.updatedAt.compareTo(b.application.updatedAt);
  });
  return list;
}

/// The Inbox tab: approvals and alerts together (the redesign's change 7).
/// Approvals come **one at a time**: one card shows what will be sent; after
/// Approve or Reject the card says what happened and "Next" brings the next
/// one, so a second tap never lands on a different job. Each decision is one
/// request to the desktop, whose Rust core does the gating; nothing is
/// decided here. Form questions are answered in place; updates (the
/// desktop's notifications) follow.
class InboxScreen extends StatefulWidget {
  const InboxScreen({this.standalone = false, this.initialFilter, super.key});

  /// Pushed (from Start my day) rather than a tab: shows a back button.
  final bool standalone;
  final InboxFilter? initialFilter;

  @override
  State<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends State<InboxScreen> {
  late InboxFilter _filter = widget.initialFilter ?? InboxFilter.all;
  NavController? _nav;

  @override
  void initState() {
    super.initState();
    _nav = Provider.of<NavController?>(context, listen: false);
    _nav?.addListener(_onNav);
    _onNav();
  }

  void _onNav() {
    final f = _nav?.takeInboxFilter();
    if (f != null && mounted) setState(() => _filter = f);
  }

  @override
  void dispose() {
    _nav?.removeListener(_onNav);
    super.dispose();
  }

  Future<void> _refresh() async {
    await Future.wait([
      context.read<ApplicationsController>().refresh(),
      if (Provider.of<NotificationsController?>(context, listen: false) != null) context.read<NotificationsController>().refresh(),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final apps = context.watch<ApplicationsController>();
    final alerts = Provider.of<NotificationsController?>(context);
    final connection = context.watch<ConnectionController>();
    final counts = InboxCounts.from(apps.items);
    final offline = connection.desktopReachable ? null : (connection.connected ? desktopOfflineMessage : notConnectedMessage);
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final showApprovals = _filter == InboxFilter.all || _filter == InboxFilter.approve;
    final showQuestions = _filter == InboxFilter.all || _filter == InboxFilter.questions;
    final showUpdates = _filter == InboxFilter.all || _filter == InboxFilter.updates;
    final updates = alerts?.items ?? const <AppNotification>[];

    Widget chip(InboxFilter f, String label) => ChoiceChip(
          label: Text(label),
          selected: _filter == f,
          onSelected: (_) => setState(() => _filter = f),
        );

    final body = RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: widget.standalone ? const EdgeInsets.fromLTRB(16, 8, 16, 24) : pagePadding,
        children: [
          if (!widget.standalone)
            PageHeader(
              title: 'Inbox',
              action: AskButton(onPressed: () {
                final api = context.read<AuthController>().api;
                if (api != null) openAssistant(context, api, page: 'Inbox');
              }),
            ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(children: [
              chip(InboxFilter.all, 'All ${counts.needsYou}'),
              const SizedBox(width: 6),
              chip(InboxFilter.approve, 'Approve ${counts.approvals.length}'),
              const SizedBox(width: 6),
              chip(InboxFilter.questions, 'Questions ${counts.questions.length + counts.manual.length}'),
              const SizedBox(width: 6),
              chip(InboxFilter.updates, alerts != null && alerts.unread > 0 ? 'Updates ${alerts.unread}' : 'Updates'),
            ]),
          ),
          const SizedBox(height: 12),
          if (offline != null && (showApprovals || showQuestions) && counts.needsYou > 0)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text('$offline Approvals and answers wait for it; nothing is lost.', style: text.bodySmall?.copyWith(color: c.warning)),
            ),
          if (showApprovals) ApprovalQueue(approvals: counts.approvals, disabledReason: offline),
          if (showQuestions) ...[
            for (final item in counts.questions)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: _QuestionCard(item: item, disabledReason: offline),
              ),
            for (final item in counts.manual)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: OpCard(
                  tone: OpTone.needsYou,
                  onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ApplicationDetailScreen(applicationId: item.application.id))),
                  padding: const EdgeInsets.all(14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Eyebrow(item.application.status == 'MANUAL_ACTION_REQUIRED' ? 'A step only you can do' : 'Needs your input', tone: OpTone.needsYou),
                    const SizedBox(height: 4),
                    Text('${item.job.title} · ${item.job.company}', style: text.titleSmall),
                    if (item.application.failureReason != null) Text(item.application.failureReason!, maxLines: 2, overflow: TextOverflow.ellipsis, style: text.bodySmall),
                  ]),
                ),
              ),
          ],
          if (_filter == InboxFilter.approve && counts.approvals.isEmpty) _empty('No jobs wait for your approval.'),
          if (_filter == InboxFilter.questions && counts.questions.isEmpty && counts.manual.isEmpty) _empty('No form questions wait for you.'),
          if (showUpdates) ...[
            if (_filter == InboxFilter.all && updates.isNotEmpty) const Padding(padding: EdgeInsets.only(top: 4, bottom: 4), child: Eyebrow('Updates')),
            if (updates.isEmpty && _filter == InboxFilter.updates) _empty(alerts?.error ?? 'No updates yet. Finished hunts, replies and anything that needs you show here.'),
            for (final (i, n) in updates.indexed) _UpdateRow(n: n, unread: alerts?.isUnread(n) ?? false, last: i == updates.length - 1),
          ],
          if (_filter == InboxFilter.all && counts.needsYou == 0 && updates.isEmpty) _empty('All clear. Approvals, form questions and updates from your desktop show here.'),
        ],
      ),
    );

    if (!widget.standalone) return Scaffold(body: SafeArea(bottom: false, child: body));
    return Scaffold(appBar: AppBar(title: const Text('Inbox')), body: body);
  }

  Widget _empty(String message) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 24),
        child: Text(message, style: Theme.of(context).textTheme.bodyMedium),
      );
}

/// Approvals, one at a time. After a decision the card shows the outcome and
/// waits for "Next", so the next job never slides under a second tap.
class ApprovalQueue extends StatefulWidget {
  const ApprovalQueue({required this.approvals, this.disabledReason, super.key});

  final List<ApplicationListItem> approvals;

  /// Why the desktop can't be asked right now (the buttons are disabled).
  final String? disabledReason;

  @override
  State<ApprovalQueue> createState() => _ApprovalQueueState();
}

class _ApprovalQueueState extends State<ApprovalQueue> {
  /// Decided here, until the synced list drops them.
  final Set<String> _decided = {};

  /// The card showing its outcome, and what happened.
  ApplicationListItem? _outcomeFor;
  String? _outcome;
  bool _acting = false;

  List<ApplicationListItem> get _waiting => widget.approvals.where((i) => !_decided.contains(i.application.id)).toList();

  Future<void> _decide(ApplicationListItem item, Future<RelayResponse> Function() action, String success) async {
    setState(() => _acting = true);
    final resp = await action();
    if (!mounted) return;
    setState(() {
      _acting = false;
      if (resp.ok) {
        _decided.add(item.application.id);
        _outcomeFor = item;
        _outcome = success;
      }
    });
    if (!resp.ok) showOutcome(context, resp);
  }

  Future<void> _reject(ApplicationListItem item) async {
    final reason = await textConfirmDialog(
      context,
      title: 'Reject this application?',
      message: 'Your desktop agent will stop working on ${item.job.title} at ${item.job.company}.',
      label: 'Reason (optional)',
      confirm: 'Reject',
    );
    if (reason == null || !mounted) return;
    await _decide(item, () => context.read<ApplicationsController>().reject(item.application.id, reason: reason), 'Rejected.');
  }

  @override
  Widget build(BuildContext context) {
    final waiting = _waiting;
    final outcomeFor = _outcomeFor;
    if (outcomeFor != null) {
      return Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: _DecidedCard(
          item: outcomeFor,
          outcome: _outcome ?? '',
          left: waiting.length,
          onNext: () => setState(() {
            _outcomeFor = null;
            _outcome = null;
          }),
        ),
      );
    }
    if (waiting.isEmpty) return const SizedBox.shrink();
    final item = waiting.first;
    final enabled = !_acting && widget.disabledReason == null;
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: ApprovalCard(
        item: item,
        position: '1 of ${waiting.length}',
        onApprove: enabled ? () => _decide(item, () => context.read<ApplicationsController>().approve(item.application.id), 'Approved. Your desktop is applying.') : null,
        onReject: enabled ? () => _reject(item) : null,
        onDetails: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ApplicationDetailScreen(applicationId: item.application.id))),
      ),
    );
  }
}

/// One approval: the job, the match and what will be sent, and the three
/// choices. Approve is the user's own decision for this one job.
class ApprovalCard extends StatelessWidget {
  const ApprovalCard({required this.item, required this.onApprove, required this.onReject, required this.onDetails, this.position, super.key});

  final ApplicationListItem item;
  final VoidCallback? onApprove;
  final VoidCallback? onReject;
  final VoidCallback onDetails;
  final String? position;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final job = item.job;
    final analysis = item.analysis;
    final where = [job.company, if (job.location.isNotEmpty) job.location, if (job.salary != null && job.salary!.isNotEmpty) job.salary!].join(' · ');
    final why = [
      if (analysis != null && analysis.matchedSkills.isNotEmpty) '✓ ${analysis.matchedSkills.take(3).join(', ')}',
      if (analysis != null && analysis.missingSkills.isNotEmpty) '~ asks ${analysis.missingSkills.take(2).join(', ')}',
      if (item.application.answers.isNotEmpty) '${item.application.answers.length} answers ready',
      if (job.isEmailPost && job.applyEmail != null) 'Sent by email to ${job.applyEmail}',
    ].join(' · ');
    return OpCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (position != null) Padding(padding: const EdgeInsets.only(bottom: 6), child: Eyebrow('Approve · $position', tone: OpTone.needsYou)),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(job.title, style: text.titleSmall),
                  Text(where, style: text.bodySmall),
                ]),
              ),
              if (analysis != null)
                Semantics(
                  label: '${analysis.matchScore} match',
                  child: Column(children: [
                    Text('${analysis.matchScore}', style: text.titleLarge?.copyWith(fontSize: 22, color: c.link)),
                    Text('match', style: text.bodySmall?.copyWith(fontSize: 11)),
                  ]),
                ),
            ],
          ),
          if (why.isNotEmpty) ...[const SizedBox(height: 8), Text(why, style: text.bodySmall?.copyWith(color: c.textBody))],
          const SizedBox(height: 12),
          Row(children: [
            Expanded(
              child: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: c.errorSubtle, foregroundColor: c.error),
                onPressed: onReject,
                child: const Text('Reject'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: onDetails, child: const Text('Details'))),
            const SizedBox(width: 8),
            Expanded(flex: 3, child: FilledButton(onPressed: onApprove, child: const Text('Approve'))),
          ]),
        ],
      ),
    );
  }
}

class _DecidedCard extends StatelessWidget {
  const _DecidedCard({required this.item, required this.outcome, required this.left, required this.onNext});

  final ApplicationListItem item;
  final String outcome;
  final int left;
  final VoidCallback onNext;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    return OpCard(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(children: [
            Icon(Icons.check_circle, color: c.success, size: 20),
            const SizedBox(width: 8),
            Expanded(child: Text(outcome, style: text.titleSmall)),
          ]),
          const SizedBox(height: 4),
          Text('${item.job.title} · ${item.job.company}', style: text.bodySmall),
          const SizedBox(height: 12),
          if (left > 0)
            FilledButton(onPressed: onNext, child: Text('Next ($left more)'))
          else
            OutlinedButton(onPressed: onNext, child: const Text('Done')),
        ],
      ),
    );
  }
}

/// A form question the desktop stopped on, answered in place.
class _QuestionCard extends StatelessWidget {
  const _QuestionCard({required this.item, required this.disabledReason});

  final ApplicationListItem item;
  final String? disabledReason;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return OpCard(
      tone: OpTone.needsYou,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Eyebrow('${item.job.company} form asks something new', tone: OpTone.needsYou),
          const SizedBox(height: 2),
          Text(item.job.title, style: text.bodySmall),
          const SizedBox(height: 8),
          QuestionForm(
            questions: item.application.pendingQuestions,
            disabledReason: disabledReason,
            submitLabel: 'Save',
            onSubmit: (answers) async {
              final resp = await context.read<ApplicationsController>().answerQuestions(item.application.id, answers);
              if (context.mounted) showOutcome(context, resp, success: 'Saved. Your desktop carries on.');
              return resp.ok;
            },
          ),
          const SizedBox(height: 6),
          Text('Saved to your answers and used next time.', style: text.bodySmall),
        ],
      ),
    );
  }
}

class _UpdateRow extends StatelessWidget {
  const _UpdateRow({required this.n, required this.unread, required this.last});

  final AppNotification n;
  final bool unread;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final dot = switch (n.level) { 'ERROR' => c.error, 'WARN' => c.warning, 'SUCCESS' => c.success, _ => unread ? c.primary : c.textMuted };
    final when = DateTime.tryParse(n.createdAt);
    return InkWell(
      onTap: () => openAppLink(context, n.link),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 2),
        decoration: BoxDecoration(border: last ? null : Border(bottom: BorderSide(color: c.border))),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(width: 8, height: 8, margin: const EdgeInsets.only(top: 7), decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(n.title, style: text.bodyMedium?.copyWith(color: c.textPrimary, fontWeight: unread ? FontWeight.w600 : FontWeight.w400)),
                if (n.body.isNotEmpty) Text(n.body, maxLines: 3, overflow: TextOverflow.ellipsis, style: text.bodySmall),
                if (when != null) Text(timeAgo(when), style: text.bodySmall?.copyWith(fontSize: 12, color: c.textMuted)),
              ]),
            ),
          ],
        ),
      ),
    );
  }
}
