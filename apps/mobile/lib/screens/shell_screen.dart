import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../learn/interviews_screen.dart';
import '../learn/mock_interview_page.dart';
import '../learn/prep_detail_page.dart';
import '../learn/study_screen.dart';
import '../logic/links.dart';
import '../services/link_bus.dart';
import '../state/applications_controller.dart';
import '../state/nav_controller.dart';
import '../state/notifications_controller.dart';
import 'about_screen.dart';
import 'application_detail_screen.dart';
import 'home_screen.dart';
import 'job_sites_screen.dart';
import 'inbox_screen.dart';
import 'more_screen.dart';
import 'portfolio_messages_screen.dart';
import 'start_my_day_screen.dart';

/// Opens the screen a notification links to: switches tab, then pushes a
/// detail screen when the link names one.
void openAppLink(BuildContext context, AppLink link) {
  final nav = context.read<NavController>();
  switch (link.kind) {
    case LinkKind.application:
      nav.openInbox();
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ApplicationDetailScreen(applicationId: link.id!)));
    case LinkKind.applications:
      nav.openInbox(InboxFilter.approve);
    // Job lists left the phone: the Inbox holds what needs the user.
    case LinkKind.jobs:
      nav.openInbox();
    case LinkKind.jobSites:
      nav.select(tabMore);
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const JobSitesScreen()));
    case LinkKind.interviewPrep:
      nav.openInterviews();
      openPrep(context, link.id!);
    case LinkKind.interviewPreps:
      nav.openInterviews();
    case LinkKind.mockInterview:
      nav.openInterviews();
      openMockInterview(context, link.id!);
    case LinkKind.portfolioMessages:
      nav.select(tabMore);
      openPortfolioMessages(context);
    case LinkKind.portfolioMessage:
      nav.select(tabMore);
      // The inbox under the message, so Back lands there.
      openPortfolioMessages(context);
      openPortfolioMessage(context, link.id!);
    // The morning notification: opens the plan, waiting for the user's Start.
    case LinkKind.startMyDay:
      nav.select(tabToday);
      openStartMyDay(context);
    case LinkKind.home:
      nav.select(tabToday);
  }
}

/// The signed-in shell (the redesign's change 7: the phone approves, studies
/// and practises): Today, Study, Interviews, Inbox, More.
class AppShell extends StatelessWidget {
  const AppShell({super.key});

  @override
  Widget build(BuildContext context) => const AppLinkListener(child: _Shell());
}

/// Opens the screens notification taps link to ([LinkBus]): the ones tapped
/// while [child] is up, and the one that launched the app (a cold start),
/// taken once the first frame is drawn.
class AppLinkListener extends StatefulWidget {
  const AppLinkListener({required this.child, super.key});

  final Widget child;

  @override
  State<AppLinkListener> createState() => _AppLinkListenerState();
}

class _AppLinkListenerState extends State<AppLinkListener> {
  StreamSubscription<AppLink>? _linkSub;

  @override
  void initState() {
    super.initState();
    // Notification taps: now, and any that launched the app before this existed.
    _linkSub = LinkBus.instance.links.listen((_) => _takeLink());
    WidgetsBinding.instance.addPostFrameCallback((_) => _takeLink());
  }

  void _takeLink() {
    if (!mounted) return;
    final link = LinkBus.instance.take();
    if (link == null) return;
    // Close any detail screen first so the link opens from the shell.
    Navigator.of(context).popUntil((route) => route.isFirst);
    openAppLink(context, link);
  }

  @override
  void dispose() {
    _linkSub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

class _Shell extends StatelessWidget {
  const _Shell();

  @override
  Widget build(BuildContext context) {
    final nav = context.watch<NavController>();
    final unread = context.watch<NotificationsController>().unread;
    final inbox = InboxCounts.from(context.watch<ApplicationsController>().items);
    // Gold: approvals and questions wait for the user; updates count too.
    final badge = inbox.needsYou + unread;

    Widget badged(IconData icon) => Badge(isLabelVisible: badge > 0, label: Text(badge > 99 ? '99+' : '$badge'), child: Icon(icon));

    return Scaffold(
      body: Column(
        children: [
          const UpdateBanner(),
          Expanded(
            child: IndexedStack(
              index: nav.tab,
              children: const [HomeScreen(), StudyScreen(), InterviewsScreen(), InboxScreen(), MoreScreen()],
            ),
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: nav.tab,
        onDestinationSelected: (i) {
          // Leaving the Inbox counts as having seen its updates.
          if (nav.tab == tabInbox && i != tabInbox) context.read<NotificationsController>().markAllSeen();
          nav.select(i);
        },
        destinations: [
          const NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Today'),
          const NavigationDestination(icon: Icon(Icons.menu_book_outlined), selectedIcon: Icon(Icons.menu_book), label: 'Study'),
          const NavigationDestination(icon: Icon(Icons.mic_none), selectedIcon: Icon(Icons.mic), label: 'Interviews'),
          NavigationDestination(icon: badged(Icons.inbox_outlined), selectedIcon: badged(Icons.inbox), label: 'Inbox'),
          const NavigationDestination(icon: Icon(Icons.more_horiz), selectedIcon: Icon(Icons.more_horiz), label: 'More'),
        ],
      ),
    );
  }
}
