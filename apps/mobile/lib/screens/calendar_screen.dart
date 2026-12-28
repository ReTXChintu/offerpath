import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../learn/prep_detail_page.dart';
import '../learn/ui.dart';
import '../models/calendar.dart';
import '../services/api_client.dart';
import '../state/auth_controller.dart';
import '../theme/theme.dart';
import '../widgets/op.dart';
import 'application_detail_screen.dart';

/// The calendar on the phone (More → Calendar): an agenda of the next four
/// weeks from `GET /calendar/events` (interviews, preps, Google Calendar and
/// the user's own events), and adding a reminder. Linking Google Calendar
/// stays on the desktop and the web (it needs the secret iCal address).
class CalendarScreen extends StatefulWidget {
  const CalendarScreen({this.now, super.key});

  /// For tests.
  final DateTime? now;

  @override
  State<CalendarScreen> createState() => _CalendarScreenState();
}

class _CalendarScreenState extends State<CalendarScreen> {
  Future<CalendarAgenda>? _agenda;

  ApiClient? get _api => context.read<AuthController>().api;

  DateTime get _from {
    final now = widget.now ?? DateTime.now();
    return DateTime(now.year, now.month, now.day);
  }

  @override
  void initState() {
    super.initState();
    _load();
  }

  void _load() {
    final api = _api;
    if (api == null) return;
    setState(() => _agenda = api.calendarEvents(_from, _from.add(const Duration(days: 28))));
  }

  Future<void> _add() async {
    final api = _api;
    if (api == null) return;
    final added = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _AddEventSheet(api: api, now: widget.now ?? DateTime.now()),
    );
    if (added == true && mounted) _load();
  }

  void _openItem(CalendarItem item) {
    if (item.prepId != null) {
      openPrep(context, item.prepId!);
    } else if (item.applicationId != null) {
      Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ApplicationDetailScreen(applicationId: item.applicationId!)));
    }
  }

  Future<void> _delete(CalendarItem item) async {
    final api = _api;
    if (api == null || item.eventId == null) return;
    final messenger = ScaffoldMessenger.of(context);
    try {
      await api.deleteCalendarEvent(item.eventId!);
      _load();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(learnErrorMessage(e))));
    }
  }

  @override
  Widget build(BuildContext context) {
    final o = OpColors.of(context);
    final text = Theme.of(context).textTheme;
    final local = MaterialLocalizations.of(context);
    String time(DateTime at) => local.formatTimeOfDay(TimeOfDay.fromDateTime(at), alwaysUse24HourFormat: MediaQuery.alwaysUse24HourFormatOf(context));
    return Scaffold(
      appBar: AppBar(title: const Text('Calendar')),
      floatingActionButton: FloatingActionButton.extended(onPressed: _add, icon: const Icon(Icons.add), label: const Text('Reminder')),
      body: FutureBuilder<CalendarAgenda>(
        future: _agenda,
        builder: (context, snap) {
          if (snap.hasError) return LearnErrorView(title: "Couldn't load the calendar", error: snap.error, onRetry: _load);
          final agenda = snap.data;
          if (agenda == null) return const Center(child: CircularProgressIndicator());
          final days = agendaByDay(agenda.items);
          return RefreshIndicator(
            onRefresh: () async => _load(),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 96),
              children: [
                if (agenda.googleError != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text('Google Calendar: ${agenda.googleError}', style: text.bodySmall?.copyWith(color: o.warning))),
                if (!agenda.googleLinked)
                  Padding(padding: const EdgeInsets.only(bottom: 12), child: Text('Link Google Calendar on your desktop or the web to see its events here.', style: text.bodySmall)),
                if (days.isEmpty) Text('Nothing in the next four weeks.', style: text.bodyMedium),
                for (final (day, items) in days) ...[
                  Padding(padding: const EdgeInsets.only(top: 8, bottom: 6), child: Eyebrow(local.formatFullDate(day))),
                  for (final (i, item) in items.indexed)
                    LineRow(
                      title: item.title,
                      subtitle: [
                        item.allDay ? 'All day' : time(item.startsAt),
                        switch (item.source.toUpperCase()) { 'INTERVIEW' => 'Interview', 'PREP' => 'Prep', 'GOOGLE' => 'Google', _ => item.kind == 'REMINDER' ? 'Reminder' : 'Event' },
                        ?item.location,
                      ].join(' · '),
                      end: item.isOwn
                          ? IconButton(tooltip: 'Delete', icon: Icon(Icons.delete_outline, color: o.textSecondary), onPressed: () => _delete(item))
                          : (item.isInterview ? Eyebrow('Interview', tone: OpTone.needsYou) : null),
                      last: i == items.length - 1,
                      onTap: item.prepId != null || item.applicationId != null ? () => _openItem(item) : null,
                    ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }
}

class _AddEventSheet extends StatefulWidget {
  const _AddEventSheet({required this.api, required this.now});

  final ApiClient api;
  final DateTime now;

  @override
  State<_AddEventSheet> createState() => _AddEventSheetState();
}

class _AddEventSheetState extends State<_AddEventSheet> {
  final _title = TextEditingController();
  late DateTime _at = DateTime(widget.now.year, widget.now.month, widget.now.day, widget.now.hour + 1);
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    super.dispose();
  }

  Future<void> _pick() async {
    final date = await showDatePicker(context: context, initialDate: _at, firstDate: DateTime(widget.now.year, widget.now.month, widget.now.day), lastDate: widget.now.add(const Duration(days: 365)));
    if (date == null || !mounted) return;
    final t = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(_at));
    if (t == null) return;
    setState(() => _at = DateTime(date.year, date.month, date.day, t.hour, t.minute));
  }

  Future<void> _save() async {
    if (_title.text.trim().isEmpty) {
      setState(() => _error = 'Say what to remind you of.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.api.addCalendarEvent(title: _title.text, startsAt: _at, remindMinutesBefore: 0);
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = learnErrorMessage(e);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final local = MaterialLocalizations.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.viewInsetsOf(context).bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Add a reminder', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 12),
          TextField(controller: _title, autofocus: true, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(labelText: 'What')),
          const SizedBox(height: 10),
          OutlinedButton.icon(
            onPressed: _pick,
            icon: const Icon(Icons.schedule),
            label: Text('${local.formatMediumDate(_at)} · ${local.formatTimeOfDay(TimeOfDay.fromDateTime(_at))}'),
          ),
          if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: TextStyle(color: OpColors.of(context).error))),
          const SizedBox(height: 12),
          FilledButton(onPressed: _saving ? null : _save, child: Text(_saving ? 'Saving…' : 'Add')),
        ],
      ),
    );
  }
}
