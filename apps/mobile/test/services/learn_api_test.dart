import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/models/playgrounds.dart';
import 'package:offerpath_mobile/services/learn_api.dart';
import 'package:offerpath_mobile/state/learn_home_controller.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../support/fake_api.dart';
import '../support/learn_fixtures.dart';

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  const event = StepEvent(pluginId: 'sql', stepKey: 'joins/count', type: 'HINT', contentHash: 'h-count', pluginVersion: '1.0.0', ms: 30000);

  test("reads Learn's day and plugin content, and keeps copies for offline", () async {
    final fake = learnFakeApi();
    final api = LearnApi(fake.client());
    final today = await api.today();
    expect(today.offline, isFalse);
    expect(today.value.goalMinutes, 20);
    expect(today.value.today.minutes, 12);
    expect(today.value.streak.current, 9);
    // The daily mission comes first, then the step in progress.
    expect(today.value.routine.first.kind, 'mission');
    expect(today.value.routine.first.target.key, 'campfire-wrong-episode/mission');
    expect(today.value.routine[1].target.key, 'joins/count');
    expect(today.value.review.single.why, 'You needed a hint');
    expect(today.value.readiness.last.covered, isFalse);
    final content = await api.content('sql');
    expect(content.value.find('joins/count')!.$2.wrongLine!.answer, 0);
    expect(content.value.questions.single.group, 'Joins');

    fake.offline = true;
    final kept = await api.today();
    expect(kept.offline, isTrue);
    expect(kept.value.today.minutes, 12);
    final keptContent = await api.content('sql');
    expect(keptContent.offline, isTrue);
    expect(keptContent.value.lessons.single.steps, hasLength(3));
  });

  test('without a connection and no copy, says it cannot reach the server', () async {
    final fake = learnFakeApi()..offline = true;
    expect(LearnApi(fake.client()).today(), throwsA(anything));
  });

  test('sends step events, and keeps them while offline until the connection is back', () async {
    final fake = learnFakeApi();
    final api = LearnApi(fake.client());
    await api.send(event);
    expect(sentEvents(fake), ['joins/count HINT']);
    final body = fake.requests.last.body as Map;
    expect(body, {'type': 'HINT', 'ms': 30000, 'contentHash': 'h-count', 'pluginVersion': '1.0.0'});

    fake.offline = true;
    await api.send(event);
    await api.send(const StepEvent(pluginId: 'sql', stepKey: 'joins/read-me', type: 'PASS', contentHash: 'h-read', pluginVersion: '1.0.0', attempt: {'failedRuns': 0, 'hints': 0, 'solution': false}));
    expect(await api.pending(), 2);

    fake.offline = false;
    await api.today();
    expect(await api.pending(), 0);
    expect(sentEvents(fake), ['joins/count HINT', 'joins/count HINT', 'joins/read-me PASS']);
    // The queued PASS kept its attempt, for spaced review.
    final pass = fake.requests.where((r) => r.path.endsWith('read-me/events')).single.body as Map;
    expect(pass['attempt'], {'failedRuns': 0, 'hints': 0, 'solution': false});
  });

  test('drops an event the server refuses instead of retrying it forever', () async {
    final fake = learnFakeApi()..routes['POST /api/v1/playgrounds/sql/steps/joins/count/events'] = (_) => FakeReply.problem(400, 'validation-failed', 'Bad');
    final api = LearnApi(fake.client());
    await api.send(event);
    expect(await api.pending(), 0);
  });

  test('explain it back posts the answer and reads the grade', () async {
    final fake = learnFakeApi()
      ..on(
        'POST',
        '/api/v1/playgrounds/sql/steps/joins/count/explain',
        const FakeReply.ok({
          'score': 6,
          'feedback': 'Close.',
          'corrections': [
            {'quote': 'COUNT counts everything', 'problem': 'COUNT(col) skips NULLs.', 'better': 'COUNT(p.id) skips the NULL rows.'},
          ],
          'improvedAnswer': 'A LEFT JOIN keeps…',
        }),
      );
    final grade = await LearnApi(fake.client()).explainBack(pluginId: 'sql', stepKey: 'joins/count', answer: ' COUNT counts everything ', spoken: true, question: 'Explain', keyPoints: ['NULLs'], stepContext: {'pluginTitle': 'SQL', 'lessonTitle': 'Joins', 'stepTitle': 'Count', 'language': null});
    expect(grade.score, 6);
    expect(grade.feedback.corrections.single.$3, 'COUNT(p.id) skips the NULL rows.');
    expect(grade.feedback.improvedAnswer, 'A LEFT JOIN keeps…');
    final body = fake.requests.last.body as Map;
    expect(body, {
      'mode': 'explain-back',
      'step': {'pluginTitle': 'SQL', 'lessonTitle': 'Joins', 'stepTitle': 'Count'},
      'answer': 'COUNT counts everything',
      'spoken': true,
      'question': 'Explain',
      'keyPoints': ['NULLs'],
    });
  });

  test('a grade in the plan\'s shape (grade.lines, stronger, 0-1 score) reads the same', () {
    final g = ExplainGrade.fromJson({
      'grade': {
        'score': 0.7,
        'lines': [
          {'quote': 'a', 'problem': 'b', 'better': 'c'},
        ],
        'stronger': 'Better.',
      },
    });
    expect(g.score, closeTo(7, 0.001));
    expect(g.feedback.corrections.single.$1, 'a');
    expect(g.feedback.improvedAnswer, 'Better.');
  });

  test('transcribe sends the recording as base64 to the prep speech endpoint', () async {
    final fake = learnFakeApi()..on('POST', '/api/v1/interview-preps/speech/transcribe', const FakeReply.ok({'text': ' Hello there '}));
    final text = await LearnApi(fake.client()).transcribe([1, 2, 3], 'audio/mp4', context: 'joins');
    expect(text, 'Hello there');
    expect(fake.requests.last.body, {'audioBase64': 'AQID', 'mimeType': 'audio/mp4', 'context': 'joins'});
  });

  test('the controller shows the copy kept on the phone when offline', () async {
    final fake = learnFakeApi();
    final controller = LearnHomeController(LearnApi(fake.client()));
    await controller.refresh();
    expect(controller.offline, isFalse);
    expect(controller.today!.plugins.single.pluginId, 'sql');
    // Content is kept in the background after a live load.
    await controller.keeping;
    fake.offline = true;
    await controller.refresh();
    expect(controller.offline, isTrue);
    expect(controller.today!.today.minutes, 12);
    final content = await controller.content('sql');
    expect(content.title, 'SQL (PostgreSQL)');
  });
}
