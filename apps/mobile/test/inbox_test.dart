import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/models/app_notification.dart';
import 'package:offerpath_mobile/models/envelope.dart';
import 'package:offerpath_mobile/screens/inbox_screen.dart';
import 'package:offerpath_mobile/services/hub_client.dart';
import 'package:offerpath_mobile/state/applications_controller.dart';
import 'package:offerpath_mobile/state/auth_controller.dart';
import 'package:offerpath_mobile/state/connection_controller.dart';
import 'package:offerpath_mobile/state/nav_controller.dart';
import 'package:offerpath_mobile/state/notifications_controller.dart';
import 'package:offerpath_mobile/theme/theme.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fakes.dart';

Map<String, dynamic> _row(String id, String title, int score, {String status = 'READY_FOR_REVIEW', List<Map<String, Object?>> questions = const []}) => {
      'application': {'id': id, 'jobId': 'j-$id', 'status': status, 'pendingQuestions': questions, 'updatedAt': '2026-12-24T08:00:00Z'},
      'job': {'id': 'j-$id', 'title': title, 'company': 'Co $id', 'location': 'Bengaluru'},
      'analysis': {'matchScore': score, 'relevant': true, 'matchedSkills': ['Node', 'React']},
    };

/// The Inbox: approvals one at a time, each one request to the desktop.
Future<(FakeConnectionController, ApplicationsController)> _pump(WidgetTester tester, List<Map<String, dynamic>> rows, {bool online = true}) async {
  SharedPreferences.setMockInitialValues({});
  tester.view.physicalSize = const Size(1080, 2400);
  tester.view.devicePixelRatio = 2;
  addTearDown(tester.view.reset);
  final auth = AuthController();
  final fake = FakeConnectionController(auth)
    ..socketState = SocketState.connected
    ..desktopOnline = online;
  fake.stubbed['list_applications'] = RelayResponse(ok: true, data: rows);
  final apps = ApplicationsController(fake);
  await apps.refresh();
  final alerts = NotificationsController(auth, fake)
    ..items = [
      AppNotification.fromJson(const {'id': 'n1', 'level': 'SUCCESS', 'kind': 'X', 'title': 'Zeta replied: recruiter call Fri 11:00', 'body': '', 'linkPage': 'home', 'createdAt': '2026-12-24T08:52:00Z'}),
    ];
  await tester.pumpWidget(MultiProvider(
    providers: [
      ChangeNotifierProvider<AuthController>.value(value: auth),
      ChangeNotifierProvider<ConnectionController>.value(value: fake),
      ChangeNotifierProvider<ApplicationsController>.value(value: apps),
      ChangeNotifierProvider<NotificationsController>.value(value: alerts),
      ChangeNotifierProvider<NavController>.value(value: NavController()),
    ],
    child: MaterialApp(theme: buildTheme(Brightness.dark), home: const InboxScreen()),
  ));
  await tester.pumpAndSettle();
  return (fake, apps);
}

void main() {
  testWidgets('approvals show one at a time, best match first, with updates below', (tester) async {
    await _pump(tester, [_row('a', 'Backend Engineer', 80), _row('b', 'Senior Full Stack Engineer', 91)]);
    expect(find.text('All 2'), findsOneWidget);
    expect(find.text('Approve 2'), findsOneWidget);
    expect(find.text('Senior Full Stack Engineer'), findsOneWidget);
    expect(find.text('Backend Engineer'), findsNothing, reason: 'only one approval card at a time');
    expect(find.text('APPROVE · 1 OF 2'), findsOneWidget);
    expect(find.text('Zeta replied: recruiter call Fri 11:00'), findsOneWidget);
  });

  testWidgets('approve sends one request for that job, then waits for Next before the next card', (tester) async {
    final (fake, _) = await _pump(tester, [_row('a', 'Backend Engineer', 80), _row('b', 'Senior Full Stack Engineer', 91)]);
    fake.stubbed['approve_application'] = const RelayResponse(ok: true, data: {});
    await tester.tap(find.widgetWithText(FilledButton, 'Approve'));
    await tester.pumpAndSettle();

    final approvals = fake.calls.where((c) => c.type == 'approve_application').toList();
    expect(approvals.single.payload, {'id': 'b'});
    expect(find.text('Approved. Your desktop is applying.'), findsOneWidget);
    // The next job is not under the finger until the user asks for it.
    expect(find.text('Backend Engineer'), findsNothing);
    expect(find.widgetWithText(FilledButton, 'Approve'), findsNothing);

    await tester.tap(find.text('Next (1 more)'));
    await tester.pumpAndSettle();
    expect(find.text('Backend Engineer'), findsOneWidget);
    expect(fake.calls.where((c) => c.type == 'approve_application').length, 1, reason: 'Next never approves');
  });

  testWidgets('reject asks for a reason and sends reject_application', (tester) async {
    final (fake, _) = await _pump(tester, [_row('a', 'Backend Engineer', 80)]);
    fake.stubbed['reject_application'] = const RelayResponse(ok: true, data: {});
    await tester.tap(find.widgetWithText(FilledButton, 'Reject'));
    await tester.pumpAndSettle();
    expect(find.text('Reject this application?'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, 'Too far');
    await tester.tap(find.widgetWithText(FilledButton, 'Reject').last);
    await tester.pumpAndSettle();
    expect(fake.calls.where((c) => c.type == 'reject_application').single.payload, {'id': 'a', 'reason': 'Too far'});
    expect(find.text('Rejected.'), findsOneWidget);
  });

  testWidgets('a refusal from the desktop keeps the card and says why', (tester) async {
    final (fake, _) = await _pump(tester, [_row('a', 'Backend Engineer', 80)]);
    fake.stubbed['approve_application'] = const RelayResponse(ok: false, errorCode: 'INVALID_TRANSITION', errorMessage: 'This application was already sent.');
    await tester.tap(find.widgetWithText(FilledButton, 'Approve'));
    await tester.pumpAndSettle();
    expect(find.text('This application was already sent.'), findsOneWidget);
    expect(find.text('Backend Engineer'), findsOneWidget);
  });

  testWidgets('with the desktop offline the buttons are disabled before the tap', (tester) async {
    final (fake, _) = await _pump(tester, [_row('a', 'Backend Engineer', 80)], online: false);
    final approve = tester.widget<FilledButton>(find.widgetWithText(FilledButton, 'Approve'));
    expect(approve.onPressed, isNull);
    expect(find.textContaining('Your desktop is offline'), findsOneWidget);
    expect(fake.calls.where((c) => c.type == 'approve_application'), isEmpty);
  });

  testWidgets('a new form question is answered in place', (tester) async {
    final (fake, _) = await _pump(tester, [
      _row('q', 'Frontend Engineer', 70, status: 'WAITING_FOR_USER', questions: [
        {'id': 'x', 'question': 'Earliest joining date?', 'fieldType': 'text', 'required': true},
      ]),
    ]);
    expect(find.text('CO Q FORM ASKS SOMETHING NEW'), findsOneWidget);
    fake.stubbed['answer_application_questions'] = const RelayResponse(ok: true, data: {});
    await tester.enterText(find.byType(TextFormField).first, '1 February 2027');
    await tester.tap(find.text('Save'));
    await tester.pumpAndSettle();
    final sent = fake.calls.where((c) => c.type == 'answer_application_questions').single;
    expect(sent.payload['id'], 'q');
    expect(sent.payload['answers'], [
      {'question': 'Earliest joining date?', 'answer': '1 February 2027'},
    ]);
  });
}
