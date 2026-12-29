import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/simple_markdown.dart';
import 'package:offerpath_mobile/learn/interviews_screen.dart';
import 'package:offerpath_mobile/learn/play/review_page.dart';
import 'package:offerpath_mobile/learn/prep_practice_page.dart';
import 'package:offerpath_mobile/services/learn_api.dart';
import 'package:offerpath_mobile/state/learn_home_controller.dart';
import 'package:offerpath_mobile/theme/theme.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/fake_api.dart';
import '../support/learn_fixtures.dart';
import '../support/prep_fixtures.dart';
import '../support/review_fixtures.dart';

/// The phone's Review queue: every source, one card at a time, graded as the
/// desktop grades it.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<(FakeApi, LearnHomeController)> load(WidgetTester tester, List<Map<String, Object?>> cards) async {
    tester.view.physicalSize = const Size(1200, 6000);
    tester.view.devicePixelRatio = 2;
    addTearDown(tester.view.reset);
    final fake = learnFakeApi(review: cards);
    final c = LearnHomeController(LearnApi(fake.client()));
    await tester.runAsync(() async {
      await c.refresh();
      await c.keeping;
    });
    return (fake, c);
  }

  Future<(FakeApi, LearnHomeController)> session(WidgetTester tester, List<Map<String, Object?>> cards) async {
    final (fake, c) = await load(tester, cards);
    await tester.pumpWidget(MaterialApp(theme: buildTheme(Brightness.dark), home: ReviewSessionPage(controller: c, cards: c.dueReviews())));
    await tester.pumpAndSettle();
    return (fake, c);
  }

  Future<void> tap(WidgetTester tester, String text) async {
    await tester.tap(find.text(text));
    await tester.pumpAndSettle();
  }

  Iterable<Map> events(FakeApi fake, String step) => fake.requests.where((r) => r.path.endsWith('$step/events')).map((r) => r.body as Map);
  List<FakeRequest> grades(FakeApi fake) => fake.requests.where((r) => r.path.endsWith('/grade')).toList();

  group('the page', () {
    Future<(FakeApi, LearnHomeController)> page(WidgetTester tester, List<Map<String, Object?>> cards) async {
      final (fake, c) = await load(tester, cards);
      await tester.pumpWidget(MaterialApp(theme: buildTheme(Brightness.dark), home: Scaffold(body: ReviewPage(controller: c))));
      await tester.pumpAndSettle();
      return (fake, c);
    }

    testWidgets('counts every source, filters by one, and says what comes back later', (tester) async {
      await page(tester, [reviewCardJson(), reviewCardJson(id: 'm', source: 'mock', title: 'Mock card', sourceLabel: 'From your mock · Gravity'), pluginCardJson(), reviewCardJson(id: 'l', title: 'Later card', dueAt: reviewFuture)]);
      expect(find.text('3 to review'), findsOneWidget);
      expect(find.text('All · 3'), findsOneWidget);
      expect(find.text('Prep answers · 1'), findsOneWidget);
      expect(find.text('From a lesson: you used a hint · SQL (PostgreSQL)'), findsOneWidget);
      expect(find.text('COMING BACK LATER · 1'), findsOneWidget);
      expect(find.text('Later card'), findsOneWidget);

      await tap(tester, 'Mock interviews · 1');
      expect(find.text('Mock card'), findsOneWidget);
      expect(find.text('Cache stampede'), findsNothing);
      await tap(tester, 'Start review');
      expect(find.text('Review · 1 of 1'), findsOneWidget);
      expect(find.text('FROM YOUR MOCK · GRAVITY'), findsOneWidget);
    });

    testWidgets('nothing due', (tester) async {
      await page(tester, []);
      expect(find.text('Nothing due for review'), findsOneWidget);
      expect(find.text('Start review'), findsNothing);
    });

    testWidgets('a card this version cannot show is named, not hidden', (tester) async {
      await page(tester, [
        {...reviewCardJson(source: 'hologram'), 'card': null},
      ]);
      expect(find.text('1 more card needs a newer version of the app, or your desktop.'), findsOneWidget);
    });

    testWidgets('loading, then an error with a way to try again', (tester) async {
      final fake = learnFakeApi()..on('GET', '/api/v1/review/queue', FakeReply.problem(500, 'error', 'The server had a problem.'));
      final c = LearnHomeController(LearnApi(fake.client()));
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: ReviewPage(controller: c))));
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      await tester.runAsync(c.refresh);
      await tester.pumpAndSettle();
      expect(find.text("Couldn't load your reviews"), findsOneWidget);
      fake.on('GET', '/api/v1/review/queue', FakeReply.ok(reviewQueueJson([reviewCardJson()])));
      await tap(tester, 'Try again');
      expect(find.text('1 to review'), findsOneWidget);
    });

    testWidgets('offline: the copy on the phone, and the reviews waiting to be sent', (tester) async {
      final (fake, c) = await page(tester, [reviewCardJson(), reviewCardJson(id: 'c2')]);
      fake.offline = true;
      await tester.runAsync(c.refresh);
      await tester.pumpAndSettle();
      expect(find.textContaining("You're offline. This is the copy saved"), findsOneWidget);
      await tap(tester, 'Start review');
      await tap(tester, 'Show the answer');
      await tap(tester, 'Missed · tomorrow');
      await tap(tester, 'Skip for now');
      expect(find.textContaining('Your reviews are saved on this phone'), findsOneWidget);
      await tap(tester, 'Done');
      expect(find.text('1 to review'), findsOneWidget);
      expect(find.textContaining('1 review is saved on this phone'), findsOneWidget);
    });
  });

  group('cards the user grades', () {
    for (final source in ['prep', 'mock', 'explain', 'practice', 'whiteboard']) {
      testWidgets('$source: the question first, then the answer, their own words apart, and the grade', (tester) async {
        final (fake, _) = await session(tester, [reviewCardJson(source: source, sourceLabel: 'From $source · 4/10')]);
        fake.on('POST', '/api/v1/review/cards/c1/grade', const FakeReply.ok({'card': null, 'graduated': false}));
        expect(find.text('FROM ${source.toUpperCase()} · 4/10'), findsOneWidget);
        expect(find.text('How do you stop a cache stampede?'), findsOneWidget);
        expect(find.textContaining('Lock per key'), findsNothing, reason: 'not before "Show the answer"');
        expect(find.textContaining('Got it'), findsNothing);

        await tap(tester, 'Show the answer');
        expect(find.text('A STRONGER ANSWER'), findsOneWidget);
        expect(find.textContaining('Lock per key'), findsOneWidget);
        expect(find.text('WHAT YOU SAID THEN'), findsOneWidget);
        expect(find.text('“I would add more servers.”'), findsOneWidget);
        expect(find.text('Missed · tomorrow'), findsOneWidget);
        await tap(tester, 'Got it · in 6 days');
        expect(grades(fake).single.body, {'grade': 'got-it'});
        expect(find.text('Reviews done'), findsOneWidget);
        expect(find.text('1 of 1 got it.'), findsOneWidget);
      });
    }

    testWidgets('a server error keeps the card and its answer; trying again works', (tester) async {
      final (fake, c) = await session(tester, [reviewCardJson(), reviewCardJson(id: 'c2')]);
      fake.on('POST', '/api/v1/review/cards/c1/grade', FakeReply.problem(500, 'error', 'The server had a problem.'));
      await tap(tester, 'Show the answer');
      await tap(tester, 'Almost · in 6 days');
      expect(find.text('Review · 1 of 2'), findsOneWidget);
      expect(find.text('The server had a problem.'), findsOneWidget);
      expect(c.dueReviews(), hasLength(2));
      fake.on('POST', '/api/v1/review/cards/c1/grade', const FakeReply.ok({}));
      await tap(tester, 'Almost · in 6 days');
      expect(find.text('Review · 2 of 2'), findsOneWidget);
      expect(find.text('Show the answer'), findsOneWidget, reason: 'the next card starts closed');
    });

    testWidgets('AI-written code never shows, even when the server sent it', (tester) async {
      await session(tester, [reviewCardJson(answer: 'Do this:\n```js\nlock.acquire(key)\n```', note: 'Say `WHERE rn = 1` too.')]);
      await tap(tester, 'Show the answer');
      expect(find.textContaining('lock.acquire', findRichText: true), findsNothing);
      expect(find.textContaining('WHERE rn', findRichText: true), findsNothing);
    });

    testWidgets('removing asks first', (tester) async {
      final (fake, c) = await session(tester, [reviewCardJson()]);
      fake.on('DELETE', '/api/v1/review/cards/c1', const FakeReply(204));
      await tap(tester, 'Remove this card');
      await tap(tester, 'Cancel');
      expect(fake.requests.where((r) => r.method == 'DELETE'), isEmpty);
      await tap(tester, 'Remove this card');
      await tap(tester, 'Remove');
      expect(fake.requests.where((r) => r.method == 'DELETE'), hasLength(1));
      expect(c.dueReviews(), isEmpty);
    });
  });

  group('recall cards grade themselves', () {
    testWidgets('a wrong choice shows the right one and why', (tester) async {
      final (fake, _) = await session(tester, [recallCardJson()]);
      fake.on('POST', '/api/v1/review/cards/r1/grade', const FakeReply.ok({'correct': false, 'correctIndex': 1}));
      expect(find.text('Show the answer'), findsNothing);
      await tap(tester, 'Nothing');
      expect(grades(fake).single.body, {'choice': 2});
      expect(find.text('Not this time. It comes back tomorrow.'), findsOneWidget);
      expect(find.text('It keeps the scope it was made in.'), findsOneWidget);
      expect(find.byIcon(Icons.check), findsOneWidget);
      expect(find.byIcon(Icons.close), findsOneWidget);
      await tap(tester, 'Finish');
      expect(find.text('0 of 1 got it.'), findsOneWidget);
    });

    testWidgets('a recall question and its explanation keep the code they are about', (tester) async {
      final (fake, _) = await session(tester, [
        reviewCardJson(
          id: 'r1',
          source: 'recall',
          prompt: 'Look at this:\n\n```js\nlet s = "hello";\ns[0] = "H";\n```\n\nWhat is `s` now?',
          answer: null,
          said: null,
          note: null,
          options: ['`Hello`', '`hello`'],
          correctIndex: 1,
          explanation: 'Build a new string: `s = "H" + s.slice(1)`.',
        ),
      ]);
      fake.on('POST', '/api/v1/review/cards/r1/grade', const FakeReply.ok({'correct': true, 'correctIndex': 1}));
      final code = find.byType(CodeBlock);
      expect(tester.widget<CodeBlock>(code).code, 'let s = "hello";\ns[0] = "H";');
      expect(tester.getSize(code).height, greaterThan(30));
      expect(find.textContaining('was removed', findRichText: true), findsNothing);
      await tester.tap(find.text('hello', findRichText: true));
      await tester.pumpAndSettle();
      expect(find.textContaining('s.slice(1)', findRichText: true), findsOneWidget);
    });

    testWidgets('an old card with no choices is graded by the user', (tester) async {
      final (fake, _) = await session(tester, [
        reviewCardJson(id: 'r1', source: 'recall', prompt: 'What is a closure?', answer: null, said: null, note: null),
      ]);
      fake.on('POST', '/api/v1/review/cards/r1/grade', const FakeReply.ok({}));
      await tap(tester, 'Show the answer');
      expect(find.text('Compare with what you know, then grade yourself.'), findsOneWidget);
      await tap(tester, 'Missed · tomorrow');
      expect(grades(fake).single.body, {'grade': 'missed'});
    });
  });

  group('lesson steps', () {
    testWidgets('a code step is read and predicted, never passed, and stays due', (tester) async {
      final (fake, c) = await session(tester, [pluginCardJson()]);
      await tap(tester, 'SELECT c.name, COUNT(*)');
      // It was passed on the desktop before, so its fix is free to see.
      expect(find.textContaining('COUNT(p.id)'), findsWidgets);
      expect(find.textContaining("The phone can't run its checks"), findsOneWidget);
      expect(events(fake, 'count').map((e) => e['type']), ['START'], reason: 'only the time studied');
      expect(grades(fake), isEmpty);
      expect(c.dueReviews(), hasLength(1));
      await tap(tester, 'Finish');
      expect(find.text('1 lesson step waits for your desktop or the web, where the checks run.'), findsOneWidget);
    });

    testWidgets('a code step that was only explained badly keeps its solution shut', (tester) async {
      await session(tester, [
        pluginCardJson(reason: 'EXPLAIN_LOW', card: {'title': 'Count with LEFT JOIN', 'prompt': 'Explain it.', 'note': 'You missed: NULL rows.', 'sourceLabel': 'From explain it back'}),
      ]);
      expect(find.text('You missed: NULL rows.'), findsOneWidget);
      await tap(tester, 'SELECT c.name, COUNT(*)');
      expect(find.text('Right.'), findsOneWidget);
      expect(find.textContaining('COUNT(p.id)'), findsNothing);
    });

    testWidgets('a prediction right first time is a clean pass; a miss brings it back tomorrow', (tester) async {
      final (fake, c) = await session(tester, [pluginCardJson(step: 'joins/guess')]);
      await tap(tester, '5');
      expect(events(fake, 'guess').single['type'], 'PASS');
      expect(events(fake, 'guess').single['attempt'], {'failedRuns': 0, 'hints': 0, 'solution': false});
      expect(c.dueReviews(), isEmpty);

      final (missed, c2) = await load(tester, [pluginCardJson(step: 'joins/guess')]);
      await tester.pumpWidget(MaterialApp(theme: buildTheme(Brightness.dark), home: ReviewSessionPage(key: UniqueKey(), controller: c2, cards: c2.dueReviews())));
      await tester.pumpAndSettle();
      await tap(tester, '3');
      await tap(tester, '5');
      expect(events(missed, 'guess').single['attempt'], {'failedRuns': 0, 'hints': 0, 'solution': true});
    });

    testWidgets('a reading step asks whether it stuck', (tester) async {
      final (fake, _) = await session(tester, [pluginCardJson(step: 'joins/read-me')]);
      await tap(tester, 'I know how');
      expect(events(fake, 'read-me').single['type'], 'PASS');
      expect(find.text('Finish'), findsOneWidget);
    });

    testWidgets("a plugin that isn't on the phone, and a step that is gone, can be passed over", (tester) async {
      await session(tester, [
        {...pluginCardJson(), 'pluginId': 'rust'},
        pluginCardJson(id: 's2', step: 'joins/old-step'),
      ]);
      expect(find.textContaining('This lesson is not on the phone'), findsOneWidget);
      await tap(tester, 'Next card');
      expect(find.textContaining('this step is not in it any more'), findsOneWidget);
      await tap(tester, 'Finish');
      expect(find.text('2 skipped.'), findsOneWidget);
    });
  });

  group('back to where it came from', () {
    testWidgets("a prep question answered well again counts as the review, and isn't graded twice", (tester) async {
      final (fake, c) = await session(tester, [
        reviewCardJson(link: {'kind': 'prep-question', 'prepId': 'p1', 'questionId': 'q1'}),
      ]);
      fake
        ..on('GET', '/api/v1/interview-preps/p1', FakeReply.ok(prepJson()))
        ..on('POST', '/api/v1/interview-preps/p1/questions/q1/answer', FakeReply.ok(prepQuestionJson(score: 8, answer: 'Better.')));
      await tap(tester, 'Answer it again in the interview');
      expect(find.byType(PrepPracticePage), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'Better.');
      await tap(tester, 'Submit');
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text('1 of 1 got it.'), findsOneWidget);
      expect(grades(fake), isEmpty);
      expect(c.dueReviews(), isEmpty);
    });

    testWidgets('a practice call review opens only once the call has ended', (tester) async {
      final (fake, _) = await session(tester, [
        reviewCardJson(source: 'practice', link: {'kind': 'path', 'path': '/practice-call/c9', 'label': 'Open the call review'}),
      ]);
      fake.on('GET', '/api/v1/practice-calls/c9', const FakeReply.ok({
        'id': 'c9',
        'status': 'ACTIVE',
        'exchanges': [
          {'id': 'e', 'question': 'What is a mutex?', 'answer': 'A lock.', 'improvedAnswer': 'One owner at a time.'},
        ],
      }));
      await tap(tester, 'Open the call review');
      expect(find.byType(PracticeReviewPage), findsOneWidget);
      expect(find.text('Still running'), findsOneWidget);
      expect(find.textContaining('One owner'), findsNothing);
    });
  });

  testWidgets('large text on a small phone does not overflow', (tester) async {
    final (_, c) = await load(tester, [reviewCardJson(), recallCardJson(), pluginCardJson()]);
    tester.view.physicalSize = const Size(720, 1280);
    await tester.pumpWidget(MaterialApp(
      theme: buildTheme(Brightness.dark),
      home: MediaQuery(
        data: const MediaQueryData(size: Size(360, 640), textScaler: TextScaler.linear(2)),
        child: ReviewSessionPage(controller: c, cards: c.dueReviews()),
      ),
    ));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text('Show the answer'), 100);
    await tap(tester, 'Show the answer');
    await tester.scrollUntilVisible(find.text('Skip for now'), 200);
    await tap(tester, 'Skip for now');
    await tester.scrollUntilVisible(find.text('Skip for now'), 200);
    await tap(tester, 'Skip for now');
    expect(find.text('Review · 3 of 3'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
