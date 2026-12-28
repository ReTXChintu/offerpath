import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../logic/labels.dart';
import '../models/envelope.dart';
import '../state/agent_controller.dart';
import '../state/connection_controller.dart';
import '../state/queue_controller.dart';
import '../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/op.dart';
import 'queue_screen.dart';

/// "Your desktop" (More, and the agent line on Today): the agent's state
/// with Stop, what's queued, and everything the desktop can be asked to
/// start from the phone. Each one runs on the computer, through the same
/// code as its own buttons; settings (auto-apply among them) stay there.
class DesktopScreen extends StatelessWidget {
  const DesktopScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Your desktop')),
      body: RefreshIndicator(
        onRefresh: () async {
          await Future.wait([context.read<AgentController>().refreshStatus(), context.read<QueueController>().refresh()]);
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
          children: const [_AgentPanel(), _QueueCard(), _Actions()],
        ),
      ),
    );
  }
}

/// The agent's state: label, run kind, progress, queued count, and Stop
/// while it's working.
class _AgentPanel extends StatelessWidget {
  const _AgentPanel();

  @override
  Widget build(BuildContext context) {
    final connection = context.watch<ConnectionController>();
    final agent = context.watch<AgentController>();
    final status = connection.agentStatus;
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final String title;
    String? subtitle;
    var busy = false;
    if (!connection.desktopReachable) {
      title = 'Desktop offline';
      subtitle = 'The agent shows here when your desktop is online.';
    } else if (status == null) {
      title = 'Checking the agent…';
    } else {
      title = agentStateLabel(status.state);
      busy = agentBusy(status.state);
      final parts = [
        if (status.runKind != null && busy) runKindLabel(status.runKind!),
        if (status.paused) 'Paused',
        if (status.queued > 0) '${status.queued} queued',
      ];
      subtitle = parts.isEmpty ? null : parts.join(' · ');
    }
    final progress = status?.progress;
    final canStop = busy && agent.unavailableReason == null && status?.state != 'STOPPING' && agent.running == null;
    return OpCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(children: [
            Container(width: 10, height: 10, decoration: BoxDecoration(color: busy ? c.success : c.textMuted, shape: BoxShape.circle)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Eyebrow('Agent'),
                Text(title, style: text.titleMedium),
                if (subtitle != null) Text(subtitle, style: text.bodySmall),
              ]),
            ),
            if (canStop)
              OutlinedButton.icon(
                onPressed: () async {
                  final resp = await agent.stop();
                  if (context.mounted) showOutcome(context, resp, success: 'Asked the agent to stop.');
                },
                icon: const Icon(Icons.stop),
                label: const Text('Stop'),
              ),
          ]),
          if (busy && progress != null) ...[
            const SizedBox(height: 12),
            ProgressLine((progress > 1 ? progress / 100 : progress).toDouble()),
          ],
        ],
      ),
    );
  }
}

/// What's waiting for the agent, in order. Hidden when nothing is.
class _QueueCard extends StatelessWidget {
  const _QueueCard();

  @override
  Widget build(BuildContext context) {
    final queue = context.watch<QueueController>();
    final theme = Theme.of(context);
    final items = queue.items;
    if (items.isEmpty && queue.count == 0) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(
          'Up next',
          subtitle: 'Starts by itself when the agent is free',
          action: TextButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const QueueScreen())), child: const Text('See all')),
        ),
        AppCard(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: items.isEmpty
              ? Padding(
                  padding: const EdgeInsets.all(12),
                  child: Row(children: [
                    const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)),
                    const SizedBox(width: 12),
                    Text('${queue.count} queued · loading…', style: theme.textTheme.bodyMedium),
                  ]),
                )
              : Column(children: [
                  for (final (i, item) in items.take(3).indexed) QueueRow(index: i + 1, item: item, compact: true),
                  if (items.length > 3)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                      child: Text('and ${items.length - 3} more', style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                    ),
                ]),
        ),
      ],
    );
  }
}

/// Everything the desktop can be asked to start from the phone.
class _Actions extends StatelessWidget {
  const _Actions();

  Future<void> _go(BuildContext context, Future<RelayResponse> Function() action, String success) async {
    final resp = await action();
    if (context.mounted) showOutcome(context, resp, success: success);
  }

  Future<void> _link(BuildContext context, AgentController agent) async {
    final url = await textConfirmDialog(
      context,
      title: 'Apply from a link',
      message: 'Paste a job link from any site Offerpath knows. Your desktop opens it, prepares the resume, then approves and applies.',
      label: 'Job link',
      hint: 'https://…',
      confirm: 'Start',
      required: true,
      maxLines: 2,
      keyboardType: TextInputType.url,
    );
    if (url == null || url.isEmpty || !context.mounted) return;
    await _go(context, () => agent.applyFromLink(url), 'Your desktop is opening the link and preparing the application.');
  }

  Future<void> _shared(BuildContext context, AgentController agent) async {
    final text = await textConfirmDialog(
      context,
      title: 'Add a job I found',
      message: 'Paste the job post. Your desktop reads it, tailors a resume and saves the application email as a Gmail draft for you to send.',
      label: 'Job post',
      hint: 'Paste the posting text…',
      confirm: 'Prepare',
      required: true,
      maxLines: 8,
    );
    if (text == null || text.isEmpty || !context.mounted) return;
    if (text.trim().length < 30) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Paste a bit more of the posting (at least a few lines).')));
      return;
    }
    await _go(context, () => agent.addSharedJob(text), 'Your desktop is reading the post and preparing the application.');
  }

  @override
  Widget build(BuildContext context) {
    final agent = context.watch<AgentController>();
    final theme = Theme.of(context);
    final unavailable = agent.unavailableReason;
    final running = agent.running;
    final can = unavailable == null && running == null;

    Widget tile(String key, String title, String subtitle, IconData icon, Color color, Future<RelayResponse> Function() action, String success, {bool primary = false}) => ActionTile(
          title: title,
          subtitle: subtitle,
          icon: icon,
          color: color,
          primary: primary,
          busy: running == key,
          onTap: can ? () => _go(context, action, success) : null,
        );

    final note = unavailable ?? (agent.busy ? 'The agent is busy${agent.queued > 0 ? ' with ${agent.queued} more queued' : ''}. Anything you start now waits its turn and runs by itself.' : null);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Run on your desktop', subtitle: 'Each one runs on your computer, exactly like its own buttons'),
        GridView.count(
          crossAxisCount: 2,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 10,
          crossAxisSpacing: 10,
          childAspectRatio: 1.25,
          children: [
            tile('start', 'Start job hunt', 'Search, score and prepare applications', Icons.play_arrow_rounded, theme.colorScheme.primary, agent.startJobHunt, 'Job hunt started on your desktop.', primary: true),
            tile('prepare', 'Prepare applications', 'Resumes for the best jobs already found', Icons.auto_awesome_outlined, theme.colorScheme.primary, agent.prepareApplications, 'Preparing applications on your desktop.'),
            tile('search', 'Search only', 'Find and score jobs, nothing prepared', Icons.search, theme.colorScheme.primary, agent.searchOnly, 'Searching your job sites.'),
            tile('posts', 'Find hiring posts', 'LinkedIn posts asking for resumes', Icons.campaign_outlined, theme.colorScheme.primary, agent.findHiringPosts, 'Looking for LinkedIn hiring posts.'),
            tile('careers', 'Company careers', 'Google, Microsoft, Accenture… on their own sites', Icons.apartment_outlined, theme.colorScheme.primary, agent.scanCompanyCareers, 'Searching company careers sites.'),
            tile('telegram', 'Scan Telegram', 'Your channels since the last scan', Icons.send_outlined, theme.colorScheme.primary, agent.scanTelegram, 'Scanning your Telegram channels.'),
            tile('inbox', 'Check Gmail', 'Replies from employers, spam included', Icons.mark_email_unread_outlined, theme.colorScheme.primary, agent.checkInbox, 'Checking Gmail for replies.'),
            ActionTile(title: 'Apply from a link', subtitle: 'Paste a job link and apply', icon: Icons.link, color: theme.colorScheme.primary, busy: running == 'link', onTap: can ? () => _link(context, agent) : null),
            ActionTile(title: 'Add a job I found', subtitle: 'Paste a post; get a resume and a draft', icon: Icons.post_add_outlined, color: theme.colorScheme.primary, busy: running == 'shared', onTap: can ? () => _shared(context, agent) : null),
          ],
        ),
        if (note != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 12, 4, 0),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(unavailable != null ? Icons.info_outline : Icons.schedule, size: 16, color: theme.colorScheme.onSurfaceVariant),
              const SizedBox(width: 8),
              Expanded(child: Text(note, style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant))),
            ]),
          ),
      ],
    );
  }
}
