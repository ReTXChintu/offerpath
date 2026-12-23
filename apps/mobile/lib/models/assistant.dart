/// Offerpath's assistant (`apps/api/src/modules/assistant`): one
/// conversation, on every device. It answers, or does a few things in the
/// app and says what it did. AI runs on the laptop's Claude, or on the
/// user's own AI key when the laptop is away.
library;

import 'json.dart';

class AssistantAction {
  const AssistantAction({required this.type, required this.ok, required this.summary, this.page, this.id});

  factory AssistantAction.fromJson(Map<String, dynamic> j) {
    final link = asMap(j['link']);
    return AssistantAction(
      type: str(j['type']),
      ok: boolOf(j['ok']),
      summary: str(j['summary']),
      page: link == null ? null : optStr(link['page']),
      id: link == null ? null : optStr(link['id']),
    );
  }

  final String type;
  final bool ok;
  final String summary;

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
