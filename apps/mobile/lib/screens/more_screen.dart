import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../learn/assistant_page.dart';
import '../learn/progress_page.dart';
import '../state/auth_controller.dart';
import '../state/portfolio_controller.dart';
import '../state/queue_controller.dart';
import '../state/update_controller.dart';
import '../theme/theme.dart';
import '../widgets/common.dart';
import '../widgets/op.dart';
import 'about_screen.dart';
import 'answers_screen.dart';
import 'calendar_screen.dart';
import 'desktop_screen.dart';
import 'portfolio_screen.dart';
import 'job_sites_screen.dart';
import 'queue_screen.dart';
import 'settings_screen.dart';

/// More (the redesign's phone More): Ask Offerpath, the calendar, progress
/// and the portfolio, your desktop (its agent, queue, job sites and saved
/// answers, as a remote control), Settings and About. Settings that belong
/// to the desktop (auto-apply among them) are not here.
class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  void _open(BuildContext context, Widget screen) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => screen));

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthController>();
    final queued = context.watch<QueueController>().count;
    final updateAvailable = context.watch<UpdateController>().showBanner;
    final portfolio = Provider.of<PortfolioController?>(context);
    final portfolioUnread = portfolio?.unread ?? 0;
    final c = OpColors.of(context);
    final text = Theme.of(context).textTheme;

    Widget tile(IconData icon, String title, String subtitle, VoidCallback onTap, {Widget? trailing}) => ListTile(
          leading: Icon(icon, color: c.primary),
          title: Text(title, style: text.titleSmall),
          subtitle: Text(subtitle, maxLines: 2, overflow: TextOverflow.ellipsis, style: text.bodySmall),
          trailing: trailing ?? Icon(Icons.chevron_right, color: c.textSecondary),
          onTap: onTap,
        );

    Widget group(List<Widget> tiles) => OpCard(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Column(children: [
            for (final (i, t) in tiles.indexed) ...[if (i > 0) const Divider(indent: 56), t],
          ]),
        );

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: ListView(
          padding: pagePadding,
          children: [
            const PageHeader(title: 'More'),
            OpCard(
              child: Row(children: [
                const BrandLogo(size: 44),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Offerpath', style: text.titleMedium),
                    Text(
                      (auth.accountEmail?.isNotEmpty ?? false) ? auth.accountEmail! : (auth.deviceName ?? ''),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: text.bodySmall,
                    ),
                  ]),
                ),
              ]),
            ),
            const SizedBox(height: 16),
            group([
              tile(Icons.auto_awesome, 'Ask Offerpath', 'Anything else, in plain words. Changes wait for your Confirm.', () {
                final api = auth.api;
                if (api != null) openAssistant(context, api, page: 'More');
              }),
              tile(Icons.calendar_month_outlined, 'Calendar', 'Interviews, preps, your events and reminders', () => _open(context, const CalendarScreen())),
            ]),
            const SizedBox(height: 16),
            const Eyebrow('You'),
            const SizedBox(height: 8),
            group([
              tile(Icons.insights_outlined, 'Progress', 'Coding score, today, weakest skills, the hunt funnel', () => _open(context, const ProgressPage())),
              if (portfolio != null)
                tile(
                  Icons.web,
                  'Portfolio',
                  portfolioUnread > 0 ? '$portfolioUnread unread message${portfolioUnread == 1 ? '' : 's'} from your site' : 'Messages from your site, drafts to publish',
                  () => _open(context, const PortfolioScreen()),
                  trailing: portfolioUnread > 0 ? CountBadge(portfolioUnread) : null,
                ),
            ]),
            const SizedBox(height: 16),
            const Eyebrow('Your desktop'),
            const SizedBox(height: 8),
            group([
              tile(Icons.computer_outlined, 'Run on your desktop', 'The agent, start a hunt, apply from a link, check Gmail', () => _open(context, const DesktopScreen())),
              tile(
                Icons.playlist_play,
                'Queue',
                queued > 0 ? '$queued task${queued == 1 ? '' : 's'} waiting for the agent' : 'What runs next, in order',
                () => _open(context, const QueueScreen()),
                trailing: queued > 0 ? CountBadge(queued, needsYou: false) : null,
              ),
              tile(Icons.language, 'Job sites', 'Keep your LinkedIn, Naukri and other profiles up to date', () => _open(context, const JobSitesScreen())),
              tile(Icons.question_answer_outlined, 'Saved answers', 'Answers the agent reuses on application forms', () => _open(context, const AnswersScreen())),
            ]),
            const SizedBox(height: 16),
            const Eyebrow('App'),
            const SizedBox(height: 8),
            group([
              tile(Icons.settings_outlined, 'Settings', 'Appearance, the morning reminder, this device, sign out', () => _open(context, const SettingsScreen())),
              tile(
                Icons.info_outline,
                'About',
                updateAvailable ? 'Update available' : 'Version and updates',
                () => _open(context, const AboutScreen()),
                trailing: updateAvailable ? const CountBadge(1) : null,
              ),
            ]),
            const SizedBox(height: 12),
            Text('Settings for the hunt, auto-apply and AI live in the desktop app and on the web.', style: text.bodySmall),
          ],
        ),
      ),
    );
  }
}
