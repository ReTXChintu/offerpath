import 'package:flutter/material.dart';

import '../../models/playgrounds.dart';
import '../ui.dart';
import 'play_widgets.dart';

/// Learn's progress, compact for a phone: the totals, the streak, readiness
/// for the next interview's skills, the last five weeks and each plugin.
class LearnProgressPage extends StatelessWidget {
  const LearnProgressPage({required this.today, super.key});

  final LearnToday today;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Progress')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
        children: [
          GridView.count(
            crossAxisCount: 2,
            shrinkWrap: true,
            physics: const NeverScrollableScrollPhysics(),
            mainAxisSpacing: 10,
            crossAxisSpacing: 10,
            childAspectRatio: 2.1,
            children: [
              _Stat(label: 'Steps done', value: '${today.stepsDone} / ${today.stepsTotal}'),
              _Stat(label: 'This week', value: '${today.minutesThisWeek} min'),
              _Stat(label: 'Streak', value: today.streak.current == 1 ? '1 day' : '${today.streak.current} days'),
              _Stat(label: 'First try', value: '${today.firstTryPercent}%'),
            ],
          ),
          const SizedBox(height: 8),
          Text(streakText(today.streak), style: TextStyle(fontSize: 12.5, color: tone.muted)),
          if (today.readiness.isNotEmpty) ...[
            const SizedBox(height: 24),
            SectionLabel(today.goalLabel.isEmpty ? 'Readiness' : 'Readiness · ${today.goalLabel}'),
            for (final r in today.readiness) _Bar(label: r.skill, percent: r.percent, note: r.covered ? null : 'No plugin teaches this yet'),
          ],
          const SizedBox(height: 24),
          const SectionLabel('The last five weeks'),
          _Weeks(days: today.days, goal: today.goalMinutes),
          const SizedBox(height: 24),
          const SectionLabel('By plugin'),
          for (final p in today.plugins) _Bar(label: p.title, percent: p.percent, trailing: '${p.done} / ${p.total}'),
        ],
      ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return LearnPanel(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(label, style: TextStyle(fontSize: 12, color: tone.muted)),
          const SizedBox(height: 2),
          Text(
            value,
            style: TextStyle(fontSize: 20, fontWeight: FontWeight.w800, color: tone.strong),
          ),
        ],
      ),
    );
  }
}

class _Bar extends StatelessWidget {
  const _Bar({required this.label, required this.percent, this.trailing, this.note});

  final String label;
  final int percent;
  final String? trailing;
  final String? note;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(label, style: TextStyle(fontSize: 14, color: tone.strong)),
              ),
              Text(trailing ?? '$percent%', style: TextStyle(fontSize: 12.5, color: tone.muted)),
            ],
          ),
          const SizedBox(height: 6),
          ClipRRect(
            borderRadius: BorderRadius.circular(3),
            child: LinearProgressIndicator(value: percent / 100, minHeight: 5, backgroundColor: tone.line),
          ),
          if (note != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(note!, style: TextStyle(fontSize: 12, color: tone.muted)),
            ),
        ],
      ),
    );
  }
}

/// 35 days in rows of seven: filled when the goal was met, faint when some
/// study happened.
class _Weeks extends StatelessWidget {
  const _Weeks({required this.days, required this.goal});

  final List<StudyDay> days;
  final int goal;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final rows = <List<StudyDay>>[];
    for (var i = 0; i < days.length; i += 7) {
      rows.add(days.sublist(i, i + 7 > days.length ? days.length : i + 7));
    }
    return Column(
      children: [
        for (final row in rows)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: Row(
              children: [
                for (final d in row)
                  Expanded(
                    child: Tooltip(
                      message: '${d.date}: ${d.minutes} min',
                      child: Container(
                        height: 22,
                        margin: const EdgeInsets.symmetric(horizontal: 3),
                        decoration: BoxDecoration(
                          color: d.goalMet
                              ? LearnTone.pass
                              : d.minutes > 0
                              ? LearnTone.pass.withValues(alpha: 0.35)
                              : tone.raised,
                          borderRadius: BorderRadius.circular(5),
                          border: Border.all(color: tone.line),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        Row(
          children: [Text('Goal: $goal min a day', style: TextStyle(fontSize: 12, color: tone.muted))],
        ),
      ],
    );
  }
}
