import 'package:flutter/material.dart';

import '../models/interview_prep.dart';
import '../widgets/common.dart';
import 'prep_widgets.dart';
import 'ui.dart';

/// Every question of a prep with what a strong answer covers, to read and
/// revise anywhere: no AI and no connection needed (the prep is already on
/// the phone). Answers given earlier and their scores are shown under each.
class PrepStudyPage extends StatelessWidget {
  const PrepStudyPage({required this.prep, super.key});

  final Prep prep;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    var number = 0;
    return Scaffold(
      appBar: AppBar(title: const Text('Questions and answers')),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 40),
        children: [
          Text('Try each one out loud first, then read what a strong answer covers.', style: TextStyle(fontSize: 13, color: tone.muted, height: 1.45)),
          for (final (title, _, questions) in prep.questionSections) ...[
            if (questions.isEmpty) const SizedBox.shrink() else const SizedBox(height: 22),
            if (questions.isNotEmpty) SectionLabel('$title · ${questions.length}'),
            for (final q in questions) _StudyCard(question: q, number: ++number),
          ],
        ],
      ),
    );
  }
}

class _StudyCard extends StatelessWidget {
  const _StudyCard({required this.question, required this.number});

  final PrepQuestion question;
  final int number;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    final q = question;
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: tone.card,
        border: Border.all(color: tone.line),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                'Q$number',
                style: TextStyle(fontSize: 12, color: tone.muted, fontWeight: FontWeight.w700),
              ),
              const SizedBox(width: 8),
              if (q.topic.isNotEmpty) Flexible(child: Tag(q.topic, color: tone.accent)),
              const Spacer(),
              if (q.score != null) Tag('Score ${formatPrepScore(q.score!)}', color: prepScoreColor(context, q.score!)),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            q.question,
            style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: tone.strong, height: 1.45),
          ),
          const SizedBox(height: 10),
          if (q.keyPoints != null && q.keyPoints!.isNotEmpty) ...[
            Text(
              'What a strong answer covers',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: tone.muted),
            ),
            const SizedBox(height: 4),
            PrepPoints(q.keyPoints!),
          ] else
            Text('The key points come with the next update of the server.', style: TextStyle(fontSize: 12.5, color: tone.muted)),
          if (q.answer != null && q.answer!.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(
              'Your last answer',
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: tone.muted),
            ),
            const SizedBox(height: 4),
            Text(q.answer!, style: TextStyle(fontSize: 13.5, color: tone.body, height: 1.5)),
          ],
        ],
      ),
    );
  }
}
