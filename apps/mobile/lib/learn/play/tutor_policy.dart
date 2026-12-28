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

const inlineCodeNotice = '_(code removed)_';

final _inlineSpan = RegExp(r'`([^`\n]+)`');
final _sqlLine = RegExp(r'^\s*(?:[-*>]\s+|\d+[.)]\s+)?(?:SELECT|INSERT INTO|UPDATE|DELETE FROM|WITH|CREATE|ALTER|DROP)\b.*\b(?:FROM|WHERE|SET|VALUES|AS|TABLE|INDEX|BY|JOIN|OVER)\b');
final _graphqlLine = RegExp(r'^\s*(?:query|mutation|subscription|fragment|type|input)\b[^\n]*\{');
final _jsLine = RegExp(r'(^|\s)(const|let|var|function|class|return|await)\s+\w+\s*[=({]');
final _clause = RegExp(r'\b(SELECT|FROM|WHERE|ORDER BY|GROUP BY|PARTITION BY|HAVING|JOIN|ON|OVER|LIMIT|SET|VALUES|RETURNING|CASE|WHEN)\b');

/// Whether an inline code span is a statement rather than a name, as
/// `looksLikeCodeSpan` does. `ROW_NUMBER()` and `LEFT JOIN` are names.
bool looksLikeCodeSpan(String span) {
  final s = span.trim();
  if (s.length > 40) return true;
  if (RegExp(r'[;{}]|=>|[^<>!]=|:=').hasMatch(s)) return true;
  if (RegExp(r'\w\s*\(\s*[^)\s][^)]*\)').hasMatch(s)) return true;
  if (RegExp(r'\b(SELECT|INSERT|UPDATE|DELETE|WITH)\b.*\b(FROM|INTO|SET|AS|WHERE|VALUES)\b', caseSensitive: false).hasMatch(s)) return true;
  if (_clause.hasMatch(s) && RegExp(r'(^|[\s(,.])[a-z_][a-z0-9_]*').hasMatch(s)) return true;
  return RegExp(r'^(query|mutation|subscription|fragment)\b').hasMatch(s);
}

/// `enforceNoCodeInProse`: the guard for every AI-written text on a review
/// card. The API applies it when the card is made; like the desktop, the
/// phone applies it once more before showing the text.
String proseOnly(String text) => [
  for (final line in stripCodeBlocks(text).split('\n'))
    if (_sqlLine.hasMatch(line) || _graphqlLine.hasMatch(line) || _jsLine.hasMatch(line))
      codeRedactedNotice
    else
      line.replaceAllMapped(_inlineSpan, (m) => looksLikeCodeSpan(m.group(1)!) ? inlineCodeNotice : m.group(0)!),
].join('\n').trim();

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
