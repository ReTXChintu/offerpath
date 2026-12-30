import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/models/employer_waiting.dart';
import 'package:offerpath_mobile/state/auth_controller.dart';
import 'package:offerpath_mobile/theme/theme.dart';
import 'package:offerpath_mobile/widgets/employers_card.dart';
import 'package:provider/provider.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'support/fake_api.dart';

Map<String, dynamic> _employer(String id, String company, {String? dueAt, bool older = false}) => {
  'applicationId': id,
  'company': company,
  'title': 'Full Stack Engineer',
  'kind': 'ASSESSMENT',
  'subject': 'Next step',
  'summary': 'A take-home task',
  'since': '2026-12-28T06:00:00.000Z',
  'dueAt': dueAt,
  'overdue': false,
  'older': older,
};

void main() {
  late FakeApi fake;

  Future<void> pump(WidgetTester tester) async {
    SharedPreferences.setMockInitialValues({'offerpath.server_url': 'http://test.local:50005'});
    FlutterSecureStorage.setMockInitialValues({'offerpath.device_token': 'dev-tok'});
    final auth = AuthController(apiFactory: (url, {token}) => fake.client(server: url, token: token ?? ''));
    await auth.loadPersisted();
    await tester.pumpWidget(ChangeNotifierProvider<AuthController>.value(
      value: auth,
      child: MaterialApp(
        theme: buildTheme(Brightness.dark),
        home: Scaffold(body: ListView(children: [EmployersCard(now: DateTime(2026, 12, 30, 9))])),
      ),
    ));
    await tester.pumpAndSettle();
  }

  setUp(() => fake = FakeApi());

  testWidgets('shows who waits and until when; Done removes it, Undo brings it back', (tester) async {
    final zorba = _employer('a1', 'Zorba', dueAt: '2027-01-04T12:00:00.000Z');
    fake
      ..on('GET', '/api/v1/today/employers', FakeReply.ok({'items': [zorba, _employer('a2', 'Old Co', older: true)]}))
      ..on('POST', '/api/v1/today/employers/a1/done', const FakeReply.ok({'items': <Object>[]}))
      ..on('DELETE', '/api/v1/today/employers/a1/done', FakeReply.ok({'items': [zorba]}));
    await pump(tester);
    expect(find.text('Employers waiting for you'), findsOneWidget);
    expect(find.text('Test or task · Due Mon 4 Jan'), findsOneWidget);
    expect(find.text('Old Co'), findsNothing);

    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();
    expect(find.text('Employers waiting for you'), findsNothing);

    await tester.tap(find.text('Undo'));
    await tester.pumpAndSettle();
    expect(find.text('Zorba'), findsOneWidget);
  });

  testWidgets('an older server without it shows nothing', (tester) async {
    await pump(tester);
    expect(find.text('Employers waiting for you'), findsNothing);
  });

  test('the deadline in words', () {
    final now = DateTime(2026, 12, 30, 23);
    EmployerWaiting due(DateTime? at, {bool overdue = false}) =>
        EmployerWaiting(applicationId: 'a', company: '', title: '', kind: 'QUESTION', summary: '', dueAt: at, overdue: overdue);
    expect(due(DateTime(2026, 12, 30, 9)).when(now), 'Due today');
    expect(due(DateTime(2026, 12, 31, 1)).when(now), 'Due tomorrow');
    expect(due(DateTime(2026, 12, 29), overdue: true).when(now), 'Was due Tue 29 Dec');
    expect(due(null).when(now), 'No deadline given');
    expect(due(null).who, 'An employer');
  });
}
