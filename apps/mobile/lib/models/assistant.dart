/// Offerpath's assistant (`apps/api/src/modules/assistant`): one
/// conversation, on every device. It answers, or does a few things in the
/// app and says what it did. AI runs on the laptop's Claude, or on the
/// user's own AI key when the laptop is away.
library;

import 'json.dart';

class AssistantAction {
  const AssistantAction({required this.type, required this.ok, required this.summary, this.page, this.id, this.status, this.navigate = false});

  factory AssistantAction.fromJson(Map<String, dynamic> j) {
    final link = asMap(j['link']);
    return AssistantAction(
      type: str(j['type']),
      ok: boolOf(j['ok']),
      summary: str(j['summary']),
      page: link == null ? null : optStr(link['page']),
      id: link == null ? null : optStr(link['id']),
      status: optStr(j['status']),
      navigate: boolOf(j['navigate']),
    );
  }

  /// `ADD_TO_TODAY`, `ADD_EVENT`, `ADD_PREP_QUESTION`, `OPEN_PAGE` or `START_LESSON`.
  final String type;
  final bool ok;

  /// What happened, or for a proposal what will happen.
  final String summary;

  /// `proposed` (waits for Confirm or Cancel), `done`, `failed`,
  /// `cancelled` or `deciding`; null on messages from before the confirm step.
  final String? status;

  /// OPEN_PAGE and START_LESSON: go there once it has run.
  final bool navigate;

  bool get isProposed => status == 'proposed';
  bool get isCancelled => status == 'cancelled';

  /// OPEN_PAGE and START_LESSON only take the user somewhere; the rest change something.
  bool get isNavigation => type == 'OPEN_PAGE' || type == 'START_LESSON';

  /// Where the result is: one of the assistant's page names, and an id.
  final String? page;
  final String? id;
}

class AssistantMessage {
  const AssistantMessage({required this.id, required this.fromUser, required this.content, this.actions = const []});

  factory AssistantMessage.fromJson(Map<String, dynamic> j) => AssistantMessage(
        id: str(j['id']),
        fromUser: j['role'] == 'user',
        content: str(j['content']),
        actions: mapList(j['actions']).map(AssistantAction.fromJson).toList(),
      );

  final String id;
  final bool fromUser;
  final String content;
  final List<AssistantAction> actions;
}
