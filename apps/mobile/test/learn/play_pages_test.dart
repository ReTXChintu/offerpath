import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/assistant_page.dart';
import 'package:offerpath_mobile/learn/play/answer_recorder.dart';
import 'package:offerpath_mobile/learn/play/explain_back_page.dart';
import 'package:offerpath_mobile/learn/play/learn_home_page.dart';
import 'package:offerpath_mobile/learn/play/learn_progress_page.dart';
import 'package:offerpath_mobile/learn/play/play_step_page.dart';
import 'package:offerpath_mobile/learn/play/review_page.dart';
import 'package:offerpath_mobile/learn/play/tutor_policy.dart';
import 'package:offerpath_mobile/learn/prep_lesson_page.dart';
import 'package:offerpath_mobile/learn/voice.dart';
import 'package:offerpath_mobile/models/interview_prep.dart';
import 'package:offerpath_mobile/models/playgrounds.dart';
import 'package:offerpath_mobile/services/learn_api.dart';
import 'package:offerpath_mobile/state/learn_home_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/fake_api.dart';
import '../support/learn_fixtures.dart';

/// The phone's new Learn (plan phase 7): Today's Learn card, read-and-predict
/// steps with the tutor policy's gate, review cards, explain it back by
/// voice, and progress.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Widget wrap(Widget child) => MaterialApp(home: Scaffold(body: child));

  Future<(FakeApi, LearnHomeController)> loaded({FakeApi? api}) async {
    final fake = api ?? learnFakeApi();
    final controller = LearnHomeController(LearnApi(fake.client()));
    await controller.refresh();
    await controller.keeping;
    return (fake, controller);
  }

  Future<PluginContent> content(LearnHomeController c) => c.content('sql');

  /// A tall phone, so whole pages are on screen without scrolling.
  void tall(WidgetTester tester) {
    tester.view.physicalSize = const Size(1200, 6000);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
  }

  Future<void> close(WidgetTester tester) async {
    await tester.pumpWidget(const SizedBox());
    await tester.pumpAndSettle();
  }

  group("Today's Learn card", () {
    testWidgets('shows minutes against the goal, the streak with its free day, and the routine', (tester) async {
      tall(tester);
      final (_, controller) = await tester.runAsync(loaded) as (FakeApi, LearnHomeController);
      await tester.pumpWidget(wrap(LearnHomePage(controller: controller)));
      await tester.pump();
      expect(find.text('12 / 20 min today'), findsOneWidget);
      expect(find.text('Streak 9 days · 1 free day left this week'), findsOneWidget);
      expect(find.text('Goal: Gravity interview · 28 Dec'), findsOneWidget);
      expect(find.text('SQL · Joins, step 1 of 3'), findsOneWidget);
      // The daily mission comes first, read and predicted here, passed on the desktop.
      expect(find.text('Every button plays the last episode'), findsOneWidget);
      expect(find.text('Daily mission'), findsOneWidget);
      expect(find.text('1 weak spot due today'), findsOneWidget);
      expect(find.text('1 to review today'), findsOneWidget);
      expect(find.text('SQL (PostgreSQL)'), findsOneWidget);
      expect(find.text('Continue: SQL · Joins, step 1 of 3'), findsOneWidget);
      await close(tester);
    });

    testWidgets('the review line opens the review tab', (tester) async {
      tall(tester);
      final (_, controller) = await tester.runAsync(loaded) as (FakeApi, LearnHomeController);
      var opened = 0;
      await tester.pumpWidget(wrap(LearnHomePage(controller: controller, onOpenReview: () => opened++)));
      await tester.pump();
      await tester.tap(find.text('SQL · Read me'));
      expect(opened, 1);
      await close(tester);
    });

    testWidgets('says when it shows the copy kept on the phone', (tester) async {
      tall(tester);
      final (fake, controller) = await tester.runAsync(loaded) as (FakeApi, LearnHomeController);
      fake.offline = true;
      await tester.runAsync(controller.refresh);
      await tester.pumpWidget(wrap(LearnHomePage(controller: controller)));
      await tester.pump();
      expect(find.textContaining("You're offline. This is the copy saved"), findsOneWidget);
      expect(find.text('SQL · Joins, step 1 of 3'), findsOneWidget);
      await close(tester);
    });
  });

  group('a code step on the phone: read and predict', () {
    Future<(FakeApi, LearnHomeController)> openCount(WidgetTester tester, {bool passed = false}) async {
      tall(tester);
      final (fake, controller) = await tester.runAsync(loaded) as (FakeApi, LearnHomeController);
      final c = await tester.runAsync(() => content(controller));
      await tester.pumpWidget(
        MaterialApp(
          home: PlayStepPage(controller: controller, content: c!, stepKey: 'joins/count', passed: passed),
        ),
      );
      await tester.pump();
      await tester.pumpAndSettle();
      return (fake, controller);
    }

    testWidgets('asks which line is wrong, and keeps the fix behind the gate', (tester) async {
      tall(tester);
      final (fake, _) = await openCount(tester);
      expect(find.text('Count with LEFT JOIN'), findsOneWidget);
      expect(find.text('This code does not do the task yet. Which line is wrong?'), findsOneWidget);
      expect(sentEvents(fake), ['joins/count START']);

      await tester.tap(find.text('FROM categories c'));
      await tester.pump();
      expect(find.text('Not quite. Read the code once more and try again.'), findsOneWidget);

      await tester.tap(find.text('SELECT c.name, COUNT(*)'));
      await tester.pump();
      expect(find.text('Right.'), findsOneWidget);
      // The fix is the solution's line: not shown before a hint or "show it anyway".
      expect(find.textContaining('COUNT(p.id)'), findsNothing);
      expect(find.text('Show the fix'), findsOneWidget);
      expect(find.text('To pass this step, write it on your computer. The checks run there.'), findsOneWidget);
      await close(tester);
    });

    testWidgets('a hint opens the gate, without code, and is sent as HINT', (tester) async {
      tall(tester);
      final (fake, _) = await openCount(tester);
      await tester.tap(find.text('Hint 1'));
      await tester.pump();
      await tester.pumpAndSettle();
      expect(find.text('Think about what COUNT(*) counts.'), findsOneWidget);
      expect(sentEvents(fake), contains('joins/count HINT'));
      // After a hint, the gap question shows without a prompt.
      expect(find.text('One line is missing from the answer. Which line fills the gap?'), findsOneWidget);
      expect(find.text('Finish the answer in your head'), findsNothing);
      expect(sentEvents(fake), isNot(contains('joins/count SOLUTION')));
      await close(tester);
    });

    testWidgets('the answer needs "Show it anyway" first, and is then sent as SOLUTION', (tester) async {
      tall(tester);
      final (fake, _) = await openCount(tester);
      await tester.tap(find.text('Finish the answer in your head'));
      await tester.pumpAndSettle();
      expect(find.text('Show the answer?'), findsOneWidget);
      await tester.tap(find.text('Not yet'));
      await tester.pumpAndSettle();
      expect(find.text(solutionGateReason), findsOneWidget);
      expect(sentEvents(fake), isNot(contains('joins/count SOLUTION')));

      await tester.tap(find.text('Finish the answer in your head'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Show it anyway'));
      await tester.pumpAndSettle();
      await tester.pumpAndSettle();
      expect(find.text('One line is missing from the answer. Which line fills the gap?'), findsOneWidget);
      expect(sentEvents(fake), contains('joins/count SOLUTION'));
      await close(tester);
    });

    testWidgets('a passed step shows the fix freely and sends no SOLUTION', (tester) async {
      tall(tester);
      final (fake, _) = await openCount(tester, passed: true);
      await tester.tap(find.text('SELECT c.name, COUNT(*)'));
      await tester.pump();
      expect(find.textContaining('COUNT(p.id)'), findsWidgets);
      expect(find.text('You passed this on your computer.'), findsOneWidget);
      expect(sentEvents(fake), isNot(contains('joins/count SOLUTION')));
      await close(tester);
    });
  });

  testWidgets('a reading step is marked done with PASS and moves on', (tester) async {
    tall(tester);
    final (fake, controller) = await tester.runAsync(loaded) as (FakeApi, LearnHomeController);
    final c = await tester.runAsync(() => content(controller));
    await tester.pumpWidget(
      MaterialApp(
        home: PlayStepPage(controller: controller, content: c!, stepKey: 'joins/read-me'),
      ),
    );
    await tester.pump();
    await tester.tap(find.text('Done, next step'));
    await tester.pumpAndSettle();
    await tester.pumpAndSettle();
    expect(sentEvents(fake), containsAllInOrder(['joins/read-me START', 'joins/read-me PASS']));
    final pass = fake.requests.where((r) => r.path.endsWith('read-me/events') && (r.body as Map)['type'] == 'PASS').single.body as Map;
    expect(pass['attempt'], {'failedRuns': 0, 'hints': 0, 'solution': false});
    // The next step: a plugin's own predict step.
    expect(find.text('Guess the rows'), findsOneWidget);
    await tester.tap(find.text('5'));
    await tester.pumpAndSettle();
    await tester.pumpAndSettle();
    expect(sentEvents(fake), contains('joins/guess PASS'));
    await close(tester);
  });

  group('review cards', () {
    testWidgets('lists what is due and why', (tester) async {
      tall(tester);
      final (_, controller) = await tester.runAsync(loaded) as (FakeApi, LearnHomeController);
      await tester.pumpWidget(wrap(ReviewPage(controller: controller)));
      await tester.pump();
      expect(find.text('1 to review today'), findsOneWidget);
      expect(find.text('You needed a hint'), findsOneWidget);
      await close(tester);
    });

    testWidgets('right first time is a clean review', (tester) async {
      tall(tester);
      final (fake, controller) = await tester.runAsync(loaded) as (FakeApi, LearnHomeController);
      await tester.pumpWidget(
        MaterialApp(
          home: ReviewSessionPage(controller: controller, cards: controller.today!.review),
        ),
      );
      await tester.pumpAndSettle();
      await tester.pump();
      expect(find.text('Review · 1 of 1'), findsOneWidget);
      await tester.tap(find.text('SELECT c.name, COUNT(*)'));
      await tester.pump();
      await tester.pumpAndSettle();
      // A passed step: the fix shows at once.
      expect(find.textContaining('COUNT(p.id)'), findsWidgets);
      final pass = fake.requests.where((r) => r.path.endsWith('count/events')).single.body as Map;
      expect(pass['type'], 'PASS');
      expect(pass['attempt'], {'failedRuns': 0, 'hints': 0, 'solution': false});
      expect(find.text('Finish'), findsOneWidget);
      await close(tester);
    });

    testWidgets('a miss brings the step back tomorrow', (tester) async {
      tall(tester);
      final (fake, controller) = await tester.runAsync(loaded) as (FakeApi, LearnHomeController);
      await tester.pumpWidget(
        MaterialApp(
          home: ReviewSessionPage(controller: controller, cards: controller.today!.review),
        ),
      );
      await tester.pumpAndSettle();
      await tester.pump();
      await tester.tap(find.text('LEFT JOIN products p'));
      await tester.pump();
      await tester.tap(find.text('SELECT c.name, COUNT(*)'));
      await tester.pump();
      await tester.pumpAndSettle();
      final pass = fake.requests.where((r) => r.path.endsWith('count/events')).single.body as Map;
      expect(pass['attempt'], {'failedRuns': 0, 'hints': 0, 'solution': true});
      await close(tester);
    });
  });

  group('explain it back', () {
    PlayStep step() => PluginContent.fromJson(sqlContentJson()).find('joins/count')!.$2;

    testWidgets('records, writes it down with the speech endpoint, and grades it line by line', (tester) async {
      tall(tester);
      final fake = learnFakeApi()
        ..on('POST', '/api/v1/interview-preps/speech/transcribe', const FakeReply.ok({'text': 'COUNT star counts the empty row'}))
        ..on(
          'POST',
          '/api/v1/playgrounds/sql/steps/joins/count/explain',
          const FakeReply.ok({
            'score': 6.5,
            'feedback': 'Right idea, say why.',
            'corrections': [
              {'quote': 'COUNT star counts the empty row', 'problem': 'Say what the row holds.', 'better': 'COUNT(*) counts the row of NULLs a LEFT JOIN adds.'},
            ],
            'covered': ['NULL rows'],
            'missed': ['COUNT(column)'],
          }),
        );
      final recorder = FakeAnswerRecorder();
      await tester.pumpWidget(
        MaterialApp(
          home: ExplainBackPage(api: LearnApi(fake.client()), pluginId: 'sql', step: step(), pluginTitle: 'SQL', lessonTitle: 'Joins', recorder: recorder),
        ),
      );
      await tester.pumpAndSettle();
      await tester.pump();
      expect(find.text('“Explain to an interviewer: Count with LEFT JOIN.”'), findsOneWidget);
      expect(find.text('Tap or hold to speak · or type'), findsOneWidget);

      await tester.tap(find.bySemanticsLabel('Record your answer'));
      await tester.pump();
      expect(recorder.recording, isTrue);
      await tester.tap(find.bySemanticsLabel('Stop recording'));
      await tester.pumpAndSettle();
      await tester.pump();
      expect(find.text('COUNT star counts the empty row'), findsOneWidget);
      final transcribe = fake.requests.firstWhere((r) => r.path.endsWith('/speech/transcribe')).body as Map;
      expect(transcribe['mimeType'], 'audio/mp4');

      await tester.tap(find.text('Grade my answer'));
      await tester.pumpAndSettle();
      await tester.pumpAndSettle();
      expect(find.text('6.5/10'), findsOneWidget);
      expect(find.text('Say instead: COUNT(*) counts the row of NULLs a LEFT JOIN adds.'), findsOneWidget);
      final body = fake.requests.firstWhere((r) => r.path.endsWith('/explain')).body as Map;
      expect(body['spoken'], isTrue);
      expect(body['mode'], 'explain-back');
      expect((body['step'] as Map)['stepTitle'], isNotEmpty);
      expect((body['step'] as Map)['pluginTitle'], isNotEmpty);
      expect(body['keyPoints'], ['COUNT(*) counts rows; COUNT of a column skips NULLs.']);
      await close(tester);
    });

    testWidgets('without an OpenAI key it uses the phone dictation, and typing always works', (tester) async {
      tall(tester);
      final fake = learnFakeApi(speech: false);
      await tester.pumpWidget(
        MaterialApp(
          home: ExplainBackPage(
            api: LearnApi(fake.client()),
            pluginId: 'sql',
            step: step(),
            recorder: FakeAnswerRecorder(),
            voice: FakeVoiceInput(transcript: 'Dictated words'),
          ),
        ),
      );
      await tester.pumpAndSettle();
      await tester.pump();
      expect(find.text('Dictation runs on your phone. Only the text is sent.'), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('Record your answer'));
      await tester.pump();
      expect(find.text('Dictated words'), findsOneWidget);
      await close(tester);
    });

    testWidgets('says plainly when the server has no grading yet, and keeps the answer', (tester) async {
      tall(tester);
      final fake = learnFakeApi();
      await tester.pumpWidget(
        MaterialApp(
          home: ExplainBackPage(api: LearnApi(fake.client()), pluginId: 'sql', step: step(), recorder: FakeAnswerRecorder()),
        ),
      );
      await tester.pumpAndSettle();
      await tester.pump();
      await tester.enterText(find.byType(TextField), 'My typed answer');
      await tester.tap(find.text('Grade my answer'));
      await tester.pumpAndSettle();
      await tester.pump();
      expect(find.textContaining("isn't on your Offerpath server yet"), findsOneWidget);
      expect(find.text('My typed answer'), findsOneWidget);
      await close(tester);
    });
  });

  testWidgets('progress: totals, streak, readiness and plugins, compact', (tester) async {
    tall(tester);
    final today = LearnToday.fromJson(learnTodayJson());
    await tester.pumpWidget(MaterialApp(home: LearnProgressPage(today: today)));
    expect(find.text('4 / 48'), findsWidgets);
    expect(find.text('52 min'), findsOneWidget);
    expect(find.text('9 days'), findsOneWidget);
    expect(find.text('75%'), findsOneWidget);
    expect(find.text('Kafka'), findsOneWidget);
    expect(find.text('No plugin teaches this yet'), findsOneWidget);
  });

  test('the tutor policy removes code from lesson answers', () {
    const reply = 'Use a LEFT JOIN.\n\n```sql\nSELECT c.name, COUNT(p.id) FROM categories c;\n```\n\nThen group.';
    final out = stripCodeBlocks(reply);
    expect(out, contains(codeRedactedNotice));
    expect(out, isNot(contains('SELECT')));
    expect(out, startsWith('Use a LEFT JOIN.'));
    expect(solutionAllowed(passed: false, hintsOpened: 0, secondsOnStep: 30), isFalse);
    expect(solutionAllowed(passed: false, hintsOpened: 1, secondsOnStep: 30), isTrue);
    expect(solutionAllowed(passed: false, hintsOpened: 0, secondsOnStep: 600), isTrue);
    expect(solutionAllowed(passed: true, hintsOpened: 0, secondsOnStep: 0), isTrue);
    expect(solutionAllowed(passed: false, hintsOpened: 0, secondsOnStep: 0, confirmed: true), isTrue);
  });

  testWidgets('Ask the tutor from a lesson removes code from its answers', (tester) async {
    tall(tester);
    final fake = FakeApi()
      ..on('GET', '/api/v1/assistant/messages', FakeReply.ok({'messages': []}))
      ..on(
        'POST',
        '/api/v1/assistant/messages',
        FakeReply.ok({
          'messages': [
            {'id': 'u', 'role': 'user', 'content': 'Just give me the code', 'actions': []},
            {'id': 'a', 'role': 'assistant', 'content': 'Count a column.\n\n```sql\nSELECT COUNT(p.id) FROM p;\n```', 'actions': []},
          ],
        }),
      );
    await tester.pumpWidget(
      MaterialApp(
        home: AssistantPage(api: fake.client(), initial: 'Just give me the code', page: lessonAssistantPage, screen: 'Lesson: Joins', voice: FakeVoiceInput(available: false)),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.textContaining('SELECT COUNT(p.id)'), findsNothing);
    expect(find.textContaining('An implementation sketch was removed'), findsOneWidget);
    expect((fake.requests.last.body as Map)['page'], 'Learn lesson');
  });

  testWidgets("Read in depth on a prep lesson opens the plugin lesson that teaches it", (tester) async {
    tall(tester);
    final fake = learnFakeApi()..on('POST', '/api/v1/interview-preps/p1/lessons/l1/read-in-depth', FakeReply.ok({'pluginId': 'sql', 'lessonId': 'joins', 'name': 'SQL (PostgreSQL) · Joins'}));
    final lesson = PrepLesson.fromJson({'id': 'l1', 'order': 0, 'topic': 'SQL joins', 'why': 'Asked a lot.', 'covers': 'joins', 'familiarity': 'REFRESH', 'status': 'READY', 'technologies': []});
    await tester.pumpWidget(
      MaterialApp(
        home: PrepLessonPage(api: fake.client(), prepId: 'p1', lesson: lesson),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('Read in depth'));
    await tester.pumpAndSettle();
    expect(find.text('Count with LEFT JOIN'), findsOneWidget);
    expect(fake.requests.where((r) => r.path.endsWith('/read-in-depth')).single.body, <String, dynamic>{});
    await close(tester);
  });
}
