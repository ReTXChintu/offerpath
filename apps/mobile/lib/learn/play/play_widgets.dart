import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../models/playgrounds.dart';
import '../../state/appearance_controller.dart';
import '../../theme/theme.dart';
import '../ui.dart';

/// Learn is dark by default (user decision, 2026-12-24), as on the desktop:
/// its pages show dark whatever the phone's own setting is.
class LearnDark extends StatelessWidget {
  const LearnDark({required this.child, super.key});

  final Widget child;

  static final ThemeData _dark = buildTheme(Brightness.dark);

  /// Dark unless the user picked Light in Settings → Appearance.
  @override
  Widget build(BuildContext context) {
    final look = Provider.of<AppearanceController?>(context, listen: true);
    if (look?.mode == ThemeMode.light) return child;
    return Theme(data: _dark, child: child);
  }
}

/// Pushes a Learn page, dark.
Future<T?> pushLearn<T>(BuildContext context, WidgetBuilder builder) => Navigator.of(context).push<T>(MaterialPageRoute<T>(builder: (c) => LearnDark(child: builder(c))));

/// "12 / 20 min today" with a thin bar.
class GoalBar extends StatelessWidget {
  const GoalBar({required this.minutes, required this.goal, super.key});

  final int minutes;
  final int goal;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final done = goal > 0 && minutes >= goal;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text.rich(
          TextSpan(
            children: [
              TextSpan(
                text: '$minutes',
                style: TextStyle(fontSize: 26, fontWeight: FontWeight.w800, color: tone.strong),
              ),
              TextSpan(
                text: ' / $goal min today',
                style: TextStyle(fontSize: 14, color: tone.muted),
              ),
            ],
          ),
        ),
        const SizedBox(height: 8),
        ClipRRect(
          borderRadius: BorderRadius.circular(4),
          child: LinearProgressIndicator(value: goal <= 0 ? 0 : (minutes / goal).clamp(0, 1).toDouble(), minHeight: 6, backgroundColor: tone.line, color: done ? LearnTone.pass : tone.accent),
        ),
      ],
    );
  }
}

/// "Streak 9 days · 1 free day left this week".
String streakText(LearnStreak s) {
  final days = s.current == 1 ? '1 day' : '${s.current} days';
  final free = s.freeDaysLeft == 1 ? '1 free day left this week' : '${s.freeDaysLeft} free days left this week';
  return 'Streak $days · $free';
}

/// "Saved 2 h ago" for a copy kept on the phone.
String savedAgo(DateTime at, [DateTime? now]) {
  final d = (now ?? DateTime.now()).difference(at);
  if (d.inMinutes < 1) return 'just now';
  if (d.inMinutes < 60) return '${d.inMinutes} min ago';
  if (d.inHours < 24) return '${d.inHours} h ago';
  return '${d.inDays} d ago';
}

/// A thin note that the page shows the copy kept on the phone.
class OfflineNote extends StatelessWidget {
  const OfflineNote(this.savedAt, {super.key});

  final DateTime savedAt;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
      decoration: BoxDecoration(color: tone.raised, borderRadius: BorderRadius.circular(10)),
      child: Row(
        children: [
          Icon(Icons.cloud_off_outlined, size: 16, color: tone.muted),
          const SizedBox(width: 8),
          Expanded(
            child: Text("You're offline. This is the copy saved ${savedAgo(savedAt)}. Your study is sent when you're back online.", style: TextStyle(fontSize: 12.5, color: tone.muted, height: 1.4)),
          ),
        ],
      ),
    );
  }
}

/// Code with line numbers, for read-and-predict questions.
class NumberedCode extends StatelessWidget {
  const NumberedCode(this.code, {this.highlightLine, super.key});

  final String code;

  /// 1-based line to mark (the wrong line, once answered).
  final int? highlightLine;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final lines = code.split('\n');
    final width = '${lines.length}'.length;
    const mono = TextStyle(fontFamily: 'monospace', fontSize: 12.5, height: 1.55);
    return Container(
      width: double.infinity,
      decoration: BoxDecoration(
        color: tone.raised,
        border: Border.all(color: tone.line),
        borderRadius: BorderRadius.circular(10),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (var i = 0; i < lines.length; i++)
              Container(
                color: highlightLine == i + 1 ? tone.fail.withValues(alpha: 0.16) : null,
                child: Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(
                        text: '${'${i + 1}'.padLeft(width)}  ',
                        style: mono.copyWith(color: tone.muted),
                      ),
                      TextSpan(
                        text: lines[i],
                        style: mono.copyWith(color: tone.strong),
                      ),
                    ],
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// One read-and-predict question: the code, the choices, then right or not.
///
/// A wrong-line's fix (and a fill-gap, which shows most of the answer) is
/// the solution, so [explainAllowed] decides whether [PhoneQuestion.explain]
/// shows; otherwise [onShowFix] asks the page to open the gate.
class PredictCard extends StatefulWidget {
  const PredictCard({required this.question, this.explainAllowed = false, this.onShowFix, this.onAnswered, this.eyebrow, super.key});

  final PhoneQuestion question;
  final bool explainAllowed;
  final VoidCallback? onShowFix;

  /// Called once, at the first right answer: true when it was right first time.
  final ValueChanged<bool>? onAnswered;
  final String? eyebrow;

  @override
  State<PredictCard> createState() => _PredictCardState();
}

class _PredictCardState extends State<PredictCard> {
  int? _picked;
  int _wrong = 0;
  bool _done = false;

  void _pick(int i) {
    if (_done) return;
    final right = i == widget.question.answer;
    setState(() {
      _picked = i;
      if (right) {
        _done = true;
      } else {
        _wrong++;
      }
    });
    if (right) widget.onAnswered?.call(_wrong == 0);
  }

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final q = widget.question;
    final wrongLine = q.kind == 'wrong-line';
    final rightLine = wrongLine ? _wrongLineNumber(q) : null;
    return LearnPanel(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (widget.eyebrow != null) ...[
            Text(
              widget.eyebrow!.toUpperCase(),
              style: const TextStyle(fontSize: 11, letterSpacing: 0.8, fontWeight: FontWeight.w700, color: LearnTone.warn),
            ),
            const SizedBox(height: 8),
          ],
          Text(q.prompt, style: TextStyle(fontSize: 15, height: 1.5, color: tone.strong)),
          const SizedBox(height: 10),
          if (q.code.isNotEmpty) ...[NumberedCode(q.code, highlightLine: _done ? rightLine : null), const SizedBox(height: 10)],
          for (var i = 0; i < q.choices.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: _Choice(
                text: q.choices[i],
                state: _picked == null
                    ? _ChoiceState.idle
                    : i == q.answer && _done
                    ? _ChoiceState.right
                    : i == _picked
                    ? _ChoiceState.wrong
                    : _ChoiceState.idle,
                onTap: _done ? null : () => _pick(i),
              ),
            ),
          if (_picked != null) ...[
            const SizedBox(height: 4),
            Text(_done ? 'Right.' : 'Not quite. Read the code once more and try again.', style: TextStyle(fontSize: 13.5, height: 1.5, color: _done ? LearnTone.pass : tone.body)),
          ],
          if (_done && q.explain.isNotEmpty) ...[
            const SizedBox(height: 8),
            if (widget.explainAllowed || (!q.showsSolution && !wrongLine))
              SelectableText(
                q.explain,
                style: TextStyle(fontSize: 13.5, height: 1.5, color: tone.body, fontFamily: wrongLine ? 'monospace' : null),
              )
            else if (widget.onShowFix != null)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(onPressed: widget.onShowFix, icon: const Icon(Icons.visibility_outlined, size: 18), label: const Text('Show the fix')),
              ),
          ],
        ],
      ),
    );
  }

  /// The wrong line's number in the code, from "Line N should be".
  static int? _wrongLineNumber(PhoneQuestion q) {
    final m = RegExp(r'^Line (\d+)').firstMatch(q.explain);
    return m == null ? null : int.tryParse(m.group(1)!);
  }
}

enum _ChoiceState { idle, right, wrong }

class _Choice extends StatelessWidget {
  const _Choice({required this.text, required this.state, this.onTap});

  final String text;
  final _ChoiceState state;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final color = switch (state) {
      _ChoiceState.right => LearnTone.pass,
      _ChoiceState.wrong => tone.fail,
      _ChoiceState.idle => tone.line,
    };
    return Material(
      color: state == _ChoiceState.idle ? tone.raised : color.withValues(alpha: 0.13),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: BorderSide(color: color),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  text,
                  style: TextStyle(fontFamily: 'monospace', fontSize: 12.5, height: 1.4, color: tone.strong),
                ),
              ),
              if (state == _ChoiceState.right) const Icon(Icons.check, size: 18, color: LearnTone.pass),
            ],
          ),
        ),
      ),
    );
  }
}
