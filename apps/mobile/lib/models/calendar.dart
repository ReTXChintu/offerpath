import 'json.dart';

/// The calendar on the phone (`GET /calendar/events`, docs/calendar.md):
/// recorded interviews, interview preps, Google Calendar events and the
/// user's own events and reminders, in one list.
class CalendarItem {
  const CalendarItem({
    required this.id,
    required this.source,
    required this.title,
    required this.startsAt,
    this.endsAt,
    this.allDay = false,
    this.location,
    this.notes,
    this.kind,
    this.remindMinutesBefore,
    this.company,
    this.role,
    this.mode,
    this.applicationId,
    this.prepId,
    this.eventId,
  });

  factory CalendarItem.fromJson(Map<String, dynamic> j) => CalendarItem(
        id: str(j['id']),
        source: str(j['source']),
        title: str(j['title']),
        startsAt: dateOf(j['startsAt'])?.toLocal() ?? epoch,
        endsAt: dateOf(j['endsAt'])?.toLocal(),
        allDay: boolOf(j['allDay']),
        location: optStr(j['location']),
        notes: optStr(j['notes']),
        kind: optStr(j['kind']),
        remindMinutesBefore: j['remindMinutesBefore'] is num ? intOf(j['remindMinutesBefore']) : null,
        company: optStr(j['company']),
        role: optStr(j['role']),
        mode: optStr(j['mode']),
        applicationId: optStr(j['applicationId']),
        prepId: optStr(j['prepId']),
        eventId: optStr(j['eventId']),
      );

  final String id;

  /// `GOOGLE`, `INTERVIEW`, `PREP` or `EVENT`.
  final String source;
  final String title;
  final DateTime startsAt;
  final DateTime? endsAt;
  final bool allDay;
  final String? location;
  final String? notes;

  /// Own events: `EVENT`, `REMINDER` or `FOLLOW_UP`.
  final String? kind;
  final int? remindMinutesBefore;
  final String? company;
  final String? role;
  final String? mode;
  final String? applicationId;
  final String? prepId;

  /// Set on the user's own events (they can be deleted here).
  final String? eventId;

  bool get isInterview => source.toUpperCase() == 'INTERVIEW';
  bool get isOwn => eventId != null;
}

class CalendarAgenda {
  const CalendarAgenda({this.items = const [], this.googleLinked = false, this.googleError});

  factory CalendarAgenda.fromJson(Map<String, dynamic> j) {
    final google = mapOrEmpty(j['google']);
    final items = mapList(j['items']).map(CalendarItem.fromJson).toList()..sort((a, b) => a.startsAt.compareTo(b.startsAt));
    return CalendarAgenda(items: items, googleLinked: boolOf(google['linked']), googleError: optStr(google['error']));
  }

  final List<CalendarItem> items;
  final bool googleLinked;
  final String? googleError;
}

/// The agenda grouped by local day, soonest first.
List<(DateTime, List<CalendarItem>)> agendaByDay(Iterable<CalendarItem> items) {
  final days = <DateTime, List<CalendarItem>>{};
  for (final item in items) {
    final d = DateTime(item.startsAt.year, item.startsAt.month, item.startsAt.day);
    (days[d] ??= []).add(item);
  }
  final keys = days.keys.toList()..sort();
  return [for (final k in keys) (k, days[k]!)];
}
