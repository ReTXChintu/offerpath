/// The morning notification ("Your day is ready"): once a day, in the
/// morning, it offers Start my day. Tapping it opens the plan; it never
/// starts the plan by itself.
library;

/// Kept on the phone: whether it's on (default on) and the day last shown.
const morningEnabledKey = 'offerpath.morning.enabled';
const morningShownKey = 'offerpath.morning.shown';

/// The morning window: from 07:00 to before 11:00, local time.
const morningFrom = 7, morningUntil = 11;

/// `YYYY-MM-DD` of [at] (local).
String dayKey(DateTime at) => '${at.year.toString().padLeft(4, '0')}-${at.month.toString().padLeft(2, '0')}-${at.day.toString().padLeft(2, '0')}';

/// Whether the background check should show it now.
bool shouldShowMorning(DateTime now, {required bool enabled, String? lastShownDay}) =>
    enabled && now.hour >= morningFrom && now.hour < morningUntil && lastShownDay != dayKey(now);
