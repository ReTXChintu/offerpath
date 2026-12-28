import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/logic/links.dart';
import 'package:offerpath_mobile/models/envelope.dart';
import 'package:offerpath_mobile/screens/home_screen.dart';
import 'package:offerpath_mobile/screens/inbox_screen.dart';
import 'package:offerpath_mobile/screens/more_screen.dart';
import 'package:offerpath_mobile/screens/shell_screen.dart';
import 'package:offerpath_mobile/services/hub_client.dart';
import 'package:offerpath_mobile/state/agent_controller.dart';
import 'package:offerpath_mobile/state/applications_controller.dart';
import 'package:offerpath_mobile/state/auth_controller.dart';
import 'package:offerpath_mobile/state/connection_controller.dart';
import 'package:offerpath_mobile/state/interview_prep_controller.dart';
import 'package:offerpath_mobile/state/learn_hub.dart';
import 'package:offerpath_mobile/state/nav_controller.dart';
import 'package:offerpath_mobile/state/notifications_controller.dart';
import 'package:offerpath_mobile/state/queue_controller.dart';
import 'package:offerpath_mobile/state/update_controller.dart';
import 'package:offerpath_mobile/theme/theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fakes.dart';

/// The phone does three jobs (approve, study, practise): five tabs, the job
/// lists gone, the Inbox badge counting what waits for the user.
void main() {
  testWidgets('five tabs: Today, Study, Interviews, Inbox, More; Inbox carries the needs-you count', (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(1080, 2400);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final auth = AuthController();
    final fake = FakeConnectionController(auth)
      ..socketState = SocketState.connected
      ..desktopOnline = true;
    fake.stubbed['list_applications'] = const RelayResponse(ok: true, data: [
      {
        'application': {'id': 'a', 'jobId': 'j', 'status': 'READY_FOR_REVIEW', 'updatedAt': '2026-12-24T08:00:00Z'},
        'job': {'id': 'j', 'title': 'Senior Full Stack Engineer', 'company': 'Razorpay'},
        'analysis': {'matchScore': 91, 'relevant': true},
      },
    ]);
    final apps = ApplicationsController(fake);
    await apps.refresh();
    final nav = NavController();
    await tester.pumpWidget(MultiProvider(
      providers: [
        ChangeNotifierProvider<AuthController>.value(value: auth),
        ChangeNotifierProvider<NavController>.value(value: nav),
        ChangeNotifierProvider<ConnectionController>.value(value: fake),
        ChangeNotifierProvider<ApplicationsController>.value(value: apps),
        ChangeNotifierProvider<NotificationsController>.value(value: NotificationsController(auth, fake)),
        ChangeNotifierProvider<InterviewPrepController>.value(value: InterviewPrepController(auth, fake)),
        ChangeNotifierProvider<LearnHub>.value(value: LearnHub(auth)),
        ChangeNotifierProvider<QueueController>.value(value: QueueController(fake)),
        ChangeNotifierProvider<AgentController>.value(value: AgentController(fake)),
        ChangeNotifierProvider<UpdateController>.value(value: UpdateController(auth)),
      ],
      child: MaterialApp(theme: buildTheme(Brightness.dark), home: const AppShell()),
    ));
    await tester.pumpAndSettle();

    final bar = find.byType(NavigationBar);
    for (final label in ['Today', 'Study', 'Interviews', 'Inbox', 'More']) {
      expect(find.descendant(of: bar, matching: find.text(label)), findsOneWidget, reason: label);
    }
    for (final gone in ['Learn', 'Hunt', 'Alerts', 'Jobs']) {
      expect(find.descendant(of: bar, matching: find.text(gone)), findsNothing, reason: gone);
    }
    expect(find.descendant(of: bar, matching: find.text('1')), findsOneWidget, reason: 'one approval waits');

    // Today: the plan starts with the approval, and the gold button.
    expect(find.byType(HomeScreen), findsOneWidget);
    expect(find.text('Approve 1 job'), findsOneWidget);
    expect(find.text('Start my day'), findsOneWidget);

    await tester.tap(find.descendant(of: bar, matching: find.text('Inbox')));
    await tester.pumpAndSettle();
    expect(nav.tab, tabInbox);
    expect(find.byType(InboxScreen), findsOneWidget);
    expect(find.text('Senior Full Stack Engineer'), findsOneWidget);

    await tester.tap(find.descendant(of: bar, matching: find.text('More')));
    await tester.pumpAndSettle();
    expect(find.byType(MoreScreen), findsOneWidget);
    for (final item in ['Ask Offerpath', 'Calendar', 'Settings', 'About']) {
      expect(find.text(item), findsOneWidget, reason: item);
    }
    expect(find.textContaining('auto-apply'), findsOneWidget, reason: 'says auto-apply lives on the desktop');
    expect(find.byType(Switch), findsNothing, reason: 'no auto-apply switch on the phone');
  });
}
