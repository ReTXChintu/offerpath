import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/study_screen.dart';
import 'package:offerpath_mobile/models/review_queue.dart';
import 'package:offerpath_mobile/screens/home_screen.dart';
import 'package:offerpath_mobile/screens/start_my_day_screen.dart';
import 'package:offerpath_mobile/state/applications_controller.dart';
import 'package:offerpath_mobile/state/auth_controller.dart';
import 'package:offerpath_mobile/state/connection_controller.dart';
import 'package:offerpath_mobile/state/learn_hub.dart';
import 'package:offerpath_mobile/theme/theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fake_api.dart';
import 'support/fakes.dart';
import 'support/learn_fixtures.dart';
import 'support/review_fixtures.dart';

/// Study's count, Today's plan and Start my day read one queue: the same
/// cards, from every source.
void main() {
  late FakeApi fake;
  late LearnHub hub;
  late AuthController auth;

  Future<void> pump(WidgetTester tester, Widget home) async {
    tester.view.physicalSize = const Size(1080, 4000);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final connection = FakeConnectionController(AuthController());
    await tester.pumpWidget(MultiProvider(
      key: UniqueKey(),
      providers: [
        ChangeNotifierProvider<AuthController>.value(value: auth),
        ChangeNotifierProvider<ConnectionController>.value(value: connection),
        ChangeNotifierProvider<ApplicationsController>.value(value: ApplicationsController(connection)),
        ChangeNotifierProvider<LearnHub>.value(value: hub),
      ],
      child: MaterialApp(theme: buildTheme(Brightness.dark), home: home),
    ));
    await tester.pumpAndSettle();
  }

  Future<void> signIn() async {
    SharedPreferences.setMockInitialValues({'offerpath.server_url': 'http://test.local:50005'});
    FlutterSecureStorage.setMockInitialValues({'offerpath.device_token': 'dev-tok'});
    // Learn's own list has one lesson step; the queue has three cards due.
    fake = learnFakeApi(review: [reviewCardJson(), recallCardJson(), pluginCardJson(), reviewCardJson(id: 'later', dueAt: reviewFuture)]);
    auth = AuthController(apiFactory: (url, {token}) => fake.client(server: url, token: token ?? ''));
    await auth.loadPersisted();
    hub = LearnHub(auth);
  }

  testWidgets('Today, Start my day and Study show the same number, and it falls everywhere after a grade', (tester) async {
    await signIn();
    // Today loads Learn by itself, and its plan follows.
    await pump(tester, const HomeScreen());
    expect(find.text('Review 3 cards'), findsOneWidget);
    await pump(tester, const StartMyDayScreen());
    expect(find.text('Review 3 cards'), findsOneWidget);
    await pump(tester, const StudyScreen());
    expect(find.text('3 cards · 3 min · offline'), findsOneWidget);

    fake.on('POST', '/api/v1/review/cards/c1/grade', const FakeReply.ok({}));
    // Not awaited: the reply comes while the test pumps.
    unawaited(hub.learn!.gradeReview(hub.learn!.dueReviews().first.view, grade: ReviewGrade.gotIt));
    await tester.pumpAndSettle();
    expect(find.text('2 cards · 2 min · offline'), findsOneWidget);
    await pump(tester, const HomeScreen());
    expect(find.text('Review 2 cards'), findsOneWidget);
    await pump(tester, const StartMyDayScreen());
    expect(find.text('Review 2 cards'), findsOneWidget);
  });

  testWidgets('Start my day opened first (the morning notification) waits for the queue', (tester) async {
    await signIn();
    await pump(tester, const StartMyDayScreen());
    expect(find.text('Review 3 cards'), findsOneWidget);
    await tester.tap(find.text('Start'));
    await tester.pumpAndSettle();
    expect(find.text('Review · 1 of 3'), findsOneWidget);
    expect(find.text('FROM THE PREP · GRAVITY · 4/10'), findsOneWidget);
  });

  testWidgets('Study says when the queue did not load, and opens the page to try again', (tester) async {
    await signIn();
    fake.on('GET', '/api/v1/review/queue', FakeReply.problem(500, 'error', 'Broken'));
    await pump(tester, const StudyScreen());
    expect(find.textContaining("Couldn't load it"), findsOneWidget);
    await tester.tap(find.textContaining("Couldn't load it"));
    await tester.pumpAndSettle();
    expect(find.text("Couldn't load your reviews"), findsOneWidget);
  });
}
