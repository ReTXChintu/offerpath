import 'json.dart';

/// An employer who asked for something in an email (`GET /today/employers`).
class EmployerWaiting {
  const EmployerWaiting({
    required this.applicationId,
    required this.company,
    required this.title,
    required this.kind,
    required this.summary,
    this.since,
    this.dueAt,
    this.overdue = false,
    this.older = false,
    this.inSpam = false,
  });

  factory EmployerWaiting.fromJson(Map<String, dynamic> j) => EmployerWaiting(
    applicationId: str(j['applicationId']),
    company: str(j['company']),
    title: str(j['title']),
    kind: str(j['kind']),
    summary: str(j['summary']).isEmpty ? str(j['subject']) : str(j['summary']),
    since: dateOf(j['since']),
    dueAt: dateOf(j['dueAt']),
    overdue: j['overdue'] == true,
    older: j['older'] == true,
    inSpam: j['inSpam'] == true,
  );

  static List<EmployerWaiting> listFrom(dynamic reply) => mapList(mapOrEmpty(reply)['items']).map(EmployerWaiting.fromJson).toList();

  final String applicationId;
  final String company;
  final String title;

  /// `QUESTION`, `ASSESSMENT`, `INTERVIEW` or `OFFER`.
  final String kind;
  final String summary;
  final DateTime? since;
  final DateTime? dueAt;
  final bool overdue;

  /// Long past: kept on the computer's Today, not on the phone.
  final bool older;
  final bool inSpam;

  String get who => company.isNotEmpty ? company : (title.isNotEmpty ? title : 'An employer');

  String get kindLabel => switch (kind) {
    'ASSESSMENT' => 'Test or task',
    'INTERVIEW' => 'Pick a time',
    'OFFER' => 'Offer',
    _ => 'Question',
  };

  /// "Due today", "Due Mon 4 Jan", "Was due Tue 20 Oct", or when they wrote.
  String when(DateTime now) {
    final due = dueAt?.toLocal();
    if (due == null) return since == null ? 'No deadline given' : 'Wrote ${_day(since!.toLocal())}';
    if (overdue) return 'Was due ${_day(due)}';
    // UTC dates, so a clock change can't shorten a day.
    final days = DateTime.utc(due.year, due.month, due.day).difference(DateTime.utc(now.year, now.month, now.day)).inDays;
    if (days <= 0) return 'Due today';
    if (days == 1) return 'Due tomorrow';
    return 'Due ${_day(due)}';
  }
}

const _weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
String _day(DateTime d) => '${_weekdays[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}';
