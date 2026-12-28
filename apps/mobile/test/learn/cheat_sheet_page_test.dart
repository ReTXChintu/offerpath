import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/cheat_sheet_page.dart';
import 'package:offerpath_mobile/learn/interviews_screen.dart';
import 'package:offerpath_mobile/learn/prep_detail_page.dart';
import 'package:offerpath_mobile/models/interview_prep.dart';
import 'package:offerpath_mobile/screens/home_screen.dart';
import 'package:offerpath_mobile/services/api_client.dart';
import 'package:offerpath_mobile/state/applications_controller.dart';
import 'package:offerpath_mobile/state/auth_controller.dart';
import 'package:offerpath_mobile/state/connection_controller.dart';
import 'package:offerpath_mobile/state/interview_prep_controller.dart';
import 'package:offerpath_mobile/theme/theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/fake_api.dart';
import '../support/fakes.dart';
import '../support/prep_fixtures.dart';

const _one = '/api/v1/interview-preps/p1';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> pump(WidgetTester tester, Widget home, {Size size = const Size(1080, 5000)}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(theme: buildTheme(Brightness.dark), home: home));
    await tester.pumpAndSettle();
  }

  Finder rich(String text) => find.textContaining(text, findRichText: true);

  testWidgets('shows every section the prep holds, and whose words each best answer is', (tester) async {
    final fake = FakeApi()..on('GET', _one, FakeReply.ok(cheatPrepJson()));
    await pump(tester, CheatSheetPage(api: fake.client(), prepId: 'p1'));
    expect(find.text('Why Acme'), findsOneWidget);
    expect(rich('Rendering: The JD stresses performance.'), findsOneWidget);
    expect(rich('You have: React and TypeScript'), findsOneWidget);
    expect(rich('Check before: Their careers page.'), findsOneWidget);
    expect(rich('Indexes: You cut a report query'), findsOneWidget);
    expect(find.text('I read the plan, then index the column it scans.'), findsOneWidget);
    expect(find.text('A stronger version of your answer'), findsOneWidget);
    expect(find.text('Your answer'), findsOneWidget);
    expect(find.text('Explain MVCC.'), findsNothing, reason: 'scored under 7');
    expect(rich('How big is the team?'), findsOneWidget);
    expect(find.textContaining('No connection'), findsNothing);
  });

  testWidgets('sections the prep has nothing for are left out; best answers say how to fill them', (tester) async {
    final fake = FakeApi()..on('GET', _one, FakeReply.ok({...prepJson(), 'plan': null}));
    await pump(tester, CheatSheetPage(api: fake.client(), prepId: 'p1'));
    expect(find.text('This prep has no plan yet.'), findsOneWidget);
    expect(find.textContaining('Answers you score 7 or more on show here.'), findsOneWidget);
    expect(find.text('Interview lines'), findsNothing);
    expect(find.text('Why Acme'), findsNothing);
    expect(find.text('Ask them'), findsNothing);
  });

  testWidgets('works with no internet for a prep that was opened before', (tester) async {
    final fake = FakeApi()..on('GET', _one, FakeReply.ok(cheatPrepJson()));
    final ApiClient api = fake.client();
    await tester.runAsync(() => api.getPrep('p1'));
    fake.offline = true;
    await pump(tester, CheatSheetPage(api: api, prepId: 'p1'));
    expect(find.textContaining('No connection: this is the copy saved on your phone'), findsOneWidget);
    expect(find.text('I read the plan, then index the column it scans.'), findsOneWidget);
  });

  testWidgets('offline, the prep already open (with a newer answer) wins over the saved copy', (tester) async {
    final fake = FakeApi()..on('GET', _one, FakeReply.ok(prepJson()));
    final api = fake.client();
    await tester.runAsync(() => api.getPrep('p1'));
    fake.offline = true;
    await pump(tester, CheatSheetPage(api: api, prepId: 'p1', prep: Prep.fromJson(cheatPrepJson())));
    expect(find.text('What is a hook?'), findsOneWidget);
  });

  testWidgets('never opened and no internet: says so, and tries again', (tester) async {
    final fake = FakeApi()
      ..on('GET', _one, FakeReply.ok(cheatPrepJson()))
      ..offline = true;
    await pump(tester, CheatSheetPage(api: fake.client(), prepId: 'p1'));
    expect(find.text("Couldn't load the cheat sheet"), findsOneWidget);
    fake.offline = false;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Your best answers'), findsOneWidget);
  });

  testWidgets('a prep still being written, and a failed one, say so', (tester) async {
    final fake = FakeApi()..on('GET', _one, FakeReply.ok(prepJson(status: 'GENERATING')));
    await pump(tester, CheatSheetPage(api: fake.client(), prepId: 'p1'));
    expect(find.text('Writing your plan and questions…'), findsOneWidget);
    fake.on('GET', _one, FakeReply.ok(prepJson(status: 'FAILED', error: 'Claude stopped.')));
    await tester.tap(find.text('Check again'));
    await tester.pumpAndSettle();
    expect(find.text('Claude stopped. Open the prep to try again.'), findsOneWidget);
  });

  testWidgets('a small phone with large text: nothing overflows, and a section is one tap away', (tester) async {
    final fake = FakeApi()..on('GET', _one, FakeReply.ok(cheatPrepJson()));
    tester.platformDispatcher.textScaleFactorTestValue = 2;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    await pump(tester, CheatSheetPage(api: fake.client(), prepId: 'p1'), size: const Size(640, 1136));
    expect(tester.takeException(), isNull);
    await tester.ensureVisible(find.widgetWithText(ActionChip, 'Best answers'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ActionChip, 'Best answers'));
    await tester.pumpAndSettle();
    expect(tester.getTopLeft(find.text('Your best answers')).dy, inInclusiveRange(0, 568));
    expect(tester.takeException(), isNull);
  });

  group('one tap away', () {
    testWidgets('from the prep', (tester) async {
      final fake = FakeApi()..on('GET', _one, FakeReply.ok(cheatPrepJson()));
      await pump(tester, PrepDetailPage(api: fake.client(), prepId: 'p1'));
      await tester.tap(find.text('Cheat sheet'));
      await tester.pumpAndSettle();
      expect(find.byType(CheatSheetPage), findsOneWidget);
    });

    for (final (name, screen) in [('Today', const HomeScreen()), ('Interviews', const InterviewsScreen())]) {
      testWidgets("from the next interview's card on $name", (tester) async {
        SharedPreferences.setMockInitialValues({'offerpath.server_url': 'http://test.local:50005'});
        FlutterSecureStorage.setMockInitialValues({'offerpath.device_token': 'dev-tok'});
        final json = cheatPrepJson(scheduledAt: DateTime.now().add(const Duration(days: 1)).toUtc().toIso8601String());
        final fake = FakeApi()
          ..on('GET', '/api/v1/interview-preps', FakeReply.ok({'preps': [json]}))
          ..on('GET', _one, FakeReply.ok(json));
        final auth = AuthController(apiFactory: (url, {token}) => fake.client(server: url, token: token ?? ''));
        await auth.loadPersisted();
        final connection = FakeConnectionController(AuthController());
        await tester.pumpWidget(MultiProvider(
          providers: [
            ChangeNotifierProvider<AuthController>.value(value: auth),
            ChangeNotifierProvider<ConnectionController>.value(value: connection),
            ChangeNotifierProvider<ApplicationsController>.value(value: ApplicationsController(connection)),
            ChangeNotifierProvider<InterviewPrepController>.value(value: InterviewPrepController(auth)),
          ],
          child: MaterialApp(theme: buildTheme(Brightness.dark), home: screen),
        ));
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Cheat sheet'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('Cheat sheet'));
        await tester.pumpAndSettle();
        expect(find.byType(CheatSheetPage), findsOneWidget);
        expect(find.byType(PrepDetailPage), findsNothing);
        await tester.scrollUntilVisible(find.text('Your best answers'), 200, scrollable: find.descendant(of: find.byType(CheatSheetPage), matching: find.byType(Scrollable)).first);
      });
    }
  });
}
