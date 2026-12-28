import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/logic/day_plan.dart';
import 'package:offerpath_mobile/logic/links.dart';
import 'package:offerpath_mobile/models/envelope.dart';
import 'package:offerpath_mobile/screens/inbox_screen.dart';
import 'package:offerpath_mobile/screens/shell_screen.dart';
import 'package:offerpath_mobile/screens/start_my_day_screen.dart';
import 'package:offerpath_mobile/services/link_bus.dart';
import 'package:offerpath_mobile/state/applications_controller.dart';
import 'package:offerpath_mobile/state/auth_controller.dart';
import 'package:offerpath_mobile/state/connection_controller.dart';
import 'package:offerpath_mobile/state/nav_controller.dart';
import 'package:offerpath_mobile/theme/theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fakes.dart';

const _plan = DayPlan([
  DayBlock(kind: DayBlockKind.needsYou, title: 'Approve 2 jobs', minutes: 1, applicationIds: ['a', 'b']),
  DayBlock(kind: DayBlockKind.review, title: 'Review 6 cards', minutes: 5),
  DayBlock(kind: DayBlockKind.lesson, title: 'SQL · Joins', minutes: 4),
]);

Future<NavController> _pump(WidgetTester tester, Widget home) async {
  SharedPreferences.setMockInitialValues({});
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  final auth = AuthController();
  final fake = FakeConnectionController(auth);
  fake.stubbed['list_applications'] = const RelayResponse(ok: true, data: []);
  final nav = NavController();
  await tester.pumpWidget(MultiProvider(
    providers: [
      ChangeNotifierProvider<AuthController>.value(value: auth),
      ChangeNotifierProvider<ConnectionController>.value(value: fake),
      ChangeNotifierProvider<ApplicationsController>.value(value: ApplicationsController(fake)),
      ChangeNotifierProvider<NavController>.value(value: nav),
    ],
    child: MaterialApp(theme: buildTheme(Brightness.dark), home: home),
  ));
  await tester.pumpAndSettle();
  return nav;
}

void main() {
  testWidgets('the plan shows as a list and waits for Start', (tester) async {
    await _pump(tester, const StartMyDayScreen(plan: _plan));
    expect(find.text('Your day · 10 min'), findsOneWidget);
    expect(find.text('Approve 2 jobs'), findsOneWidget);
    expect(find.text('Review 6 cards'), findsOneWidget);
    expect(find.text('Block 1 of 3'), findsOneWidget);
    expect(find.byType(InboxScreen), findsNothing, reason: 'nothing plays by itself');
  });

  testWidgets('Start opens the first block; coming back marks it done and the next is ready', (tester) async {
    await _pump(tester, const StartMyDayScreen(plan: _plan));
    await tester.tap(find.text('Start'));
    await tester.pumpAndSettle();
    expect(find.byType(InboxScreen), findsOneWidget);

    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.check_circle), findsOneWidget);
    expect(find.text('Block 2 of 3'), findsOneWidget);
    expect(find.text('Next: Review 6 cards'), findsOneWidget);
  });

  testWidgets('Skip moves on without opening anything', (tester) async {
    await _pump(tester, const StartMyDayScreen(plan: _plan));
    await tester.tap(find.text('Skip this block'));
    await tester.pumpAndSettle();
    expect(find.text('skipped'), findsOneWidget);
    expect(find.text('Block 2 of 3'), findsOneWidget);
    expect(find.byType(InboxScreen), findsNothing);
  });

  testWidgets('the morning notification opens Start my day without starting it', (tester) async {
    expect(resolveLink('start-my-day', null), const AppLink(LinkKind.startMyDay));
    expect(decodeLinkPayload(encodeLinkPayload('start-my-day', null)), const AppLink(LinkKind.startMyDay));
    expect(tabFor(const AppLink(LinkKind.startMyDay)), tabToday);

    LinkBus.instance.open(const AppLink(LinkKind.startMyDay));
    final nav = await _pump(tester, const AppLinkListener(child: Scaffold(body: Text('shell'))));
    expect(find.byType(StartMyDayScreen), findsOneWidget);
    expect(find.byType(InboxScreen), findsNothing);
    expect(nav.tab, tabToday);
  });
}
