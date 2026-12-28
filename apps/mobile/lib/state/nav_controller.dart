import 'package:flutter/foundation.dart';

import '../logic/links.dart';

/// The Inbox's filter chips: everything, approvals, form questions, updates.
enum InboxFilter { all, approve, questions, updates }

/// The signed-in shell's selected tab (Today, Study, Interviews, Inbox,
/// More), plus one-shot requests for a tab to open a particular way (e.g.
/// Today's "Needs you" opens the Inbox on its approvals).
class NavController extends ChangeNotifier {
  int tab = tabToday;
  InboxFilter? requestedInboxFilter;

  void select(int index) {
    if (tab == index) return;
    tab = index;
    notifyListeners();
  }

  void openStudy() => select(tabStudy);

  void openInterviews() => select(tabInterviews);

  void openInbox([InboxFilter? filter]) {
    requestedInboxFilter = filter;
    tab = tabInbox;
    notifyListeners();
  }

  InboxFilter? takeInboxFilter() {
    final f = requestedInboxFilter;
    requestedInboxFilter = null;
    return f;
  }
}
