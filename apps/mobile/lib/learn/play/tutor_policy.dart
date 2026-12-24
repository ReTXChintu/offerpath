/// The tutor's assistance policy on the phone (binding; the source is
/// `packages/ai/src/agents/policy.ts`): no code below SHOW_SOLUTION. The API
/// already applies it to plugin hints; the phone applies it once more to
/// what the tutor says about a lesson, so a reply with an implementation
/// never shows on a lesson's "Ask the tutor".
library;

/// The page name the phone sends to the assistant from a lesson: the same as
/// the desktop's, so the API applies the tutor policy's guard to the reply
/// (`LEARN_LESSON_PAGE` in apps/api/src/modules/assistant/application/assistant.service.ts).
const lessonAssistantPage = 'Learn lesson';

const codeRedactedNotice = '_(An implementation sketch was removed — working it out yourself is the point.)_';

final _fenced = RegExp(r'```[\s\S]*?```');
final _indented = RegExp(r'^(?: {4}|\t)\S.*$', multiLine: true);
final _repeated = RegExp('(?:${RegExp.escape(codeRedactedNotice)}\\s*){2,}');

/// Replaces code blocks (fenced or indented) with a notice, as `stripCodeBlocks` does.
String stripCodeBlocks(String text) {
  var out = text.replaceAll(_fenced, codeRedactedNotice).replaceAll(_indented, codeRedactedNotice);
  out = out.replaceAll(_repeated, '$codeRedactedNotice\n');
  return out.trim();
}

/// Whether [text] has a code block the policy would remove.
bool hasCodeBlock(String text) => _fenced.hasMatch(text) || _indented.hasMatch(text);

/// Ten minutes on a step opens the solution, as `SOLUTION_GATE_SECONDS`.
const solutionGateSeconds = 600;

/// The reason shown when the gate stays shut, as `checkEscalationGate` says it.
const solutionGateReason = 'Try one smaller step first, or confirm that you want the full solution.';

/// `checkEscalationGate` for SHOW_SOLUTION, as the desktop's step page uses
/// it: free once the step is passed; else one hint first, ten minutes on the
/// step, or an explicit "show it anyway".
bool solutionAllowed({required bool passed, required int hintsOpened, required int secondsOnStep, bool confirmed = false}) =>
    passed || confirmed || hintsOpened > 0 || secondsOnStep >= solutionGateSeconds;
