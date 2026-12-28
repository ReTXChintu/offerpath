import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../logic/cheat_sheet.dart';
import '../models/interview_prep.dart';
import '../services/api_client.dart';
import '../state/auth_controller.dart';
import '../state/interview_prep_controller.dart';
import '../theme/theme.dart';
import '../util/format.dart';
import '../widgets/op.dart';
import 'prep_detail_page.dart';
import 'ui.dart';

/// Opens a prep's cheat sheet (from Today, Interviews or the prep), with the
/// copy already on the phone on screen at once.
Future<void> openCheatSheet(BuildContext context, String prepId) async {
  final api = context.read<AuthController>().api;
  if (api == null) return;
  final preps = Provider.of<InterviewPrepController?>(context, listen: false);
  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => CheatSheetPage(api: api, prepId: prepId, preps: preps)));
}

/// One interview's cheat sheet, read minutes before the call: the key points,
/// why this company, the line to say for each topic, the user's best answers
/// and what to ask them. The same content as the desktop's Cheat sheet tab
/// ([buildCheatSheet]), taken only from what the prep holds. It shows the
/// prep the app already has while the newest one loads, and works from the
/// copy kept on the phone with no internet.
class CheatSheetPage extends StatefulWidget {
  const CheatSheetPage({required this.api, required this.prepId, this.prep, this.preps, super.key});

  final ApiClient api;
  final String prepId;

  /// The prep, when the page that opens this has it.
  final Prep? prep;

  /// The shared list: the prep is shown from it at once, and kept up to date.
  final InterviewPrepController? preps;

  @override
  State<CheatSheetPage> createState() => _CheatSheetPageState();
}

class _CheatSheetPageState extends State<CheatSheetPage> {
  late Prep? _prep = widget.prep ?? widget.preps?.items.where((p) => p.id == widget.prepId).firstOrNull;
  Object? _error;

  /// Set when there is no connection: when the phone's copy was saved.
  DateTime? _savedAt;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final prep = await widget.api.getPrep(widget.prepId);
      final savedAt = widget.api.prepsSavedAt;
      if (!mounted) return;
      setState(() {
        // With no connection, what the app holds is at least as new as the
        // saved copy (it has the answers given since).
        if (savedAt == null || _prep == null) _prep = prep;
        _savedAt = savedAt;
        _error = null;
      });
      if (savedAt == null) widget.preps?.put(prep);
    } catch (e) {
      if (mounted) setState(() => _error = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final prep = _prep;
    return Scaffold(
      appBar: AppBar(title: const Text('Cheat sheet')),
      body: prep == null
          ? (_error == null
                ? const Center(child: CircularProgressIndicator())
                : LearnMessage(
                    icon: Icons.error_outline,
                    title: "Couldn't load the cheat sheet",
                    body: _error is ApiException && (_error as ApiException).status == 404 ? 'This interview may have been deleted.' : prepErrorMessage(_error),
                    action: 'Try again',
                    onAction: () {
                      setState(() => _error = null);
                      _load();
                    },
                  ))
          : RefreshIndicator(onRefresh: _load, child: prep.isReady ? _Sheet(prep: prep, note: _note(context)) : _notReady(context, prep)),
    );
  }

  String? _note(BuildContext context) {
    if (_savedAt != null) return 'No connection: this is the copy saved on your phone at ${formatDateTime(context, _savedAt)}.';
    if (_error != null) return "This is the copy on your phone. The newest one didn't load: ${prepErrorMessage(_error)}";
    return null;
  }

  Widget _notReady(BuildContext context, Prep prep) => LearnMessage(
    icon: prep.isFailed ? Icons.error_outline : Icons.auto_awesome_outlined,
    title: prep.isFailed ? 'The prep did not finish' : 'Writing your plan and questions…',
    body: prep.isFailed ? '${prep.error ?? 'Something went wrong while writing it.'} Open the prep to try again.' : 'The cheat sheet is made from the prep. It shows here once the prep is ready.',
    action: prep.isFailed ? 'Open prep' : 'Check again',
    onAction: prep.isFailed
        ? () => Navigator.of(context).pushReplacement(MaterialPageRoute<void>(builder: (_) => PrepDetailPage(api: widget.api, prepId: prep.id, preps: widget.preps)))
        : _load,
  );
}

class _Sheet extends StatefulWidget {
  const _Sheet({required this.prep, this.note});

  final Prep prep;
  final String? note;

  @override
  State<_Sheet> createState() => _SheetState();
}

class _SheetState extends State<_Sheet> {
  final Map<String, GlobalKey> _keys = {};

  Future<void> _jump(String title) async {
    final target = _keys[title]?.currentContext;
    if (target != null) await Scrollable.ensureVisible(target, duration: const Duration(milliseconds: 250), curve: Curves.easeOut);
  }

  @override
  Widget build(BuildContext context) {
    final prep = widget.prep;
    final sheet = buildCheatSheet(prep);
    final text = Theme.of(context).textTheme;
    final o = OpColors.of(context);
    final read = text.bodyMedium?.copyWith(color: o.textPrimary);

    // (title, its name in the jump row, what it holds)
    final sections = <(String, String, List<Widget>)>[
      (
        'Key points',
        'Key points',
        [
          if (!sheet.hasKeyPoints) Text('This prep has no plan yet.', style: text.bodySmall),
          if (sheet.summary != null) Text(sheet.summary!, style: read),
          for (final (i, f) in sheet.focus.indexed) _Line(lead: '${i + 1}', topic: f.topic, text: f.why),
          if (sheet.youHave != null) _Line(topic: 'You have', text: sheet.youHave!),
        ],
      ),
      if (sheet.hasCompany)
        (
          'Why ${prep.company ?? 'this company'}',
          'Company',
          [
            if (sheet.whyJoin != null) Text(sheet.whyJoin!, style: read),
            if (sheet.checkBefore != null) _Line(topic: 'Check before', text: sheet.checkBefore!),
          ],
        ),
      if (sheet.lines.isNotEmpty)
        (
          'Interview lines',
          'Lines',
          [
            Text('Suggested by your Learn first lessons.', style: text.bodySmall),
            for (final (topic, line) in sheet.lines) _Line(topic: topic, text: line),
          ],
        ),
      (
        'Your best answers',
        'Best answers',
        [
          if (sheet.best.isEmpty) Text('Answers you score 7 or more on show here. Answer a few in the prep.', style: text.bodySmall),
          for (final a in sheet.best) _Best(answer: a),
        ],
      ),
      if (sheet.ask.isNotEmpty) ('Ask them', 'Ask them', [for (final q in sheet.ask) _Line(lead: '•', text: q)]),
    ];

    return SingleChildScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 40),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Eyebrow('${formatDateTime(context, prep.scheduledAt)} · ${prepCountdown(prep.scheduledAt)}', tone: OpTone.focus),
          const SizedBox(height: 4),
          Semantics(header: true, child: Text(prep.title, style: text.titleLarge)),
          if (widget.note != null) ...[const SizedBox(height: 6), Text(widget.note!, style: text.bodySmall)],
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            children: [for (final (title, short, _) in sections) ActionChip(label: Text(short), onPressed: () => _jump(title))],
          ),
          for (final (title, _, children) in sections)
            Padding(
              key: _keys.putIfAbsent(title, GlobalKey.new),
              padding: const EdgeInsets.only(top: 12),
              child: OpCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Semantics(header: true, child: Text(title, style: text.titleMedium)),
                    for (final child in children) Padding(padding: const EdgeInsets.only(top: 10), child: child),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// "1  Query planning: they run big reports", the topic in bold.
class _Line extends StatelessWidget {
  const _Line({required this.text, this.topic, this.lead});

  final String text;
  final String? topic;
  final String? lead;

  @override
  Widget build(BuildContext context) {
    final o = OpColors.of(context);
    final style = Theme.of(context).textTheme.bodyMedium?.copyWith(color: o.textPrimary);
    final line = Text.rich(
      TextSpan(
        style: style,
        children: [
          if (topic != null) TextSpan(text: text.isEmpty ? topic : '$topic: ', style: const TextStyle(fontWeight: FontWeight.w700)),
          TextSpan(text: text),
        ],
      ),
    );
    if (lead == null) return line;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('$lead', style: style?.copyWith(color: o.primary, fontWeight: FontWeight.w700)),
        const SizedBox(width: 10),
        Expanded(child: line),
      ],
    );
  }
}

/// A best answer, saying whose words it is: the user's, or the stronger
/// version written from their answer.
class _Best extends StatelessWidget {
  const _Best({required this.answer});

  final BestAnswer answer;

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(answer.question, style: text.titleSmall),
        const SizedBox(height: 6),
        Wrap(
          spacing: 8,
          runSpacing: 4,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            ScoreChip(answer.score),
            Text(answer.stronger ? 'A stronger version of your answer' : 'Your answer', style: text.bodySmall),
          ],
        ),
        const SizedBox(height: 6),
        Text(answer.text, style: text.bodyMedium?.copyWith(color: OpColors.of(context).textPrimary)),
      ],
    );
  }
}
