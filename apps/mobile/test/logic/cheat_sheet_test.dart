import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/logic/cheat_sheet.dart';
import 'package:offerpath_mobile/models/interview_prep.dart';

import '../support/prep_fixtures.dart';

/// The same content as the desktop's Cheat sheet tab
/// (`packages/learn` `InterviewWorkspace.tsx`).
void main() {
  test('key points, company, lines, best answers and what to ask, from the prep', () {
    final s = buildCheatSheet(Prep.fromJson(cheatPrepJson()));
    expect(s.summary, 'Expect React fundamentals and one system design round.');
    expect(s.focus.map((f) => f.topic), ['Rendering', 'Testing']);
    expect(s.youHave, 'React and TypeScript, three years.');
    expect(s.whyJoin, 'They build logistics APIs, like you.');
    expect(s.checkBefore, 'Their careers page.');
    // The user's angle first, else what to say in the interview; a lesson not written yet has no line.
    expect(s.lines, [('Indexes', 'You cut a report query from 9 s to 300 ms.'), ('Caching', 'Name the invalidation rule.')]);
    expect(s.ask, ['How big is the team?']);
  });

  test('best answers: 7 or more, best first, saying whose words they are', () {
    final s = buildCheatSheet(Prep.fromJson(cheatPrepJson()));
    expect(s.best.map((a) => a.question), ['How do you index a slow query?', 'What is a hook?']);
    expect((s.best[0].text, s.best[0].stronger), ('I read the plan, then index the column it scans.', true));
    expect((s.best[1].text, s.best[1].stronger), ('A function that keeps state.', false));
  });

  test('at most six best answers and six focus areas; equal scores keep their order', () {
    final prep = Prep.fromJson({
      ...prepJson(questions: [for (var i = 0; i < 9; i++) prepQuestionJson(id: 'q$i', order: i, question: 'Q$i', score: 8, answer: 'A$i')]),
      'plan': {
        'summary': '',
        'focusAreas': [for (var i = 0; i < 8; i++) {'topic': 'T$i', 'why': '', 'priority': 1}],
        'schedule': <Object>[],
      },
    });
    final s = buildCheatSheet(prep);
    expect(s.best.map((a) => a.question), ['Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5']);
    expect(s.focus.map((f) => f.topic), ['T0', 'T1', 'T2', 'T3', 'T4', 'T5']);
  });

  test('an empty prep invents nothing', () {
    final s = buildCheatSheet(Prep.fromJson({...prepJson(questions: [prepQuestionJson()]), 'plan': null}));
    expect(s.hasKeyPoints, isFalse);
    expect(s.hasCompany, isFalse);
    expect([...s.lines, ...s.best, ...s.ask], isEmpty);
  });
}
