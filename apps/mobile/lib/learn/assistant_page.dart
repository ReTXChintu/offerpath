import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../logic/links.dart';
import '../models/assistant.dart';
import '../screens/calendar_screen.dart';
import '../state/learn_hub.dart';
import '../state/nav_controller.dart';
import 'play/learn_home_page.dart';
import '../services/api_client.dart';
import 'prep_detail_page.dart';
import '../models/interview_prep.dart' show prepErrorMessage;
import 'play/tutor_policy.dart';
import 'simple_markdown.dart';
import 'ui.dart';
import 'voice.dart';

/// Offerpath's assistant on the phone: ask anything in plain language, typed
/// or spoken, to study on the go ("explain idempotency with an example",
/// "add GraphQL to my learning today"). It answers with the laptop's Claude,
/// or the user's own AI key when the laptop is away. Like the desktop's
/// panel, every change it proposes waits for **Confirm** (or Cancel); a page
/// it would open waits for **Open**. Nothing runs without the user's tap
/// (docs/assistant.md).
///
/// [initial] is sent at once (an "Ask about it" button); [page] and [screen]
/// tell it what the user was looking at.
class AssistantPage extends StatefulWidget {
  const AssistantPage({required this.api, this.initial, this.page, this.screen, this.voice, super.key});

  final ApiClient api;
  final String? initial;
  final String? page;
  final String? screen;

  /// Injected so the screen is testable without a microphone.
  final VoiceInput? voice;

  @override
  State<AssistantPage> createState() => _AssistantPageState();
}

Future<void> openAssistant(BuildContext context, ApiClient api, {String? initial, String? page, String? screen}) =>
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AssistantPage(api: api, initial: initial, page: page, screen: screen)));

const _examples = [
  'Explain exponential backoff with jitter, with a small example',
  'Quiz me on REST vs GraphQL, one question at a time',
  'What should I revise first for my next interview?',
  'Add AWS basics to my learning today',
];

class _AssistantPageState extends State<AssistantPage> {
  late final VoiceInput _voice = widget.voice ?? PlatformVoiceInput();
  final _controller = TextEditingController();
  final _scroll = ScrollController();
  List<AssistantMessage> _messages = [];
  bool _loading = true;
  bool _busy = false;
  bool _voiceReady = false;
  bool _listening = false;
  String? _pending;
  String? _error;
  String _beforeDictation = '';

  /// The proposal being decided (`messageId:index`).
  String? _deciding;

  @override
  void initState() {
    super.initState();
    _voice.prepare().then((ready) {
      if (mounted) setState(() => _voiceReady = ready);
    }).catchError((_) {});
    _load();
  }

  @override
  void dispose() {
    _voice.stop();
    _controller.dispose();
    _scroll.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final messages = await widget.api.assistantMessages();
      if (!mounted) return;
      setState(() {
        _messages = messages;
        _loading = false;
      });
      _toBottom();
      final initial = widget.initial;
      if (initial != null && initial.trim().isNotEmpty) await _send(initial);
    } catch (error) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = prepErrorMessage(error);
        });
      }
    }
  }

  void _toBottom() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (_scroll.hasClients) _scroll.jumpTo(_scroll.position.maxScrollExtent);
    });
  }

  Future<void> _send(String text) async {
    final message = text.trim();
    if (message.isEmpty || _busy) return;
    await _stopDictation();
    setState(() {
      _busy = true;
      _pending = message;
      _error = null;
    });
    _toBottom();
    try {
      final added = await widget.api.askAssistant(message, page: widget.page, screen: widget.screen, confirm: true);
      if (!mounted) return;
      if (_controller.text.trim() == message) _controller.clear();
      setState(() => _messages = [..._messages, ...added]);
    } catch (error) {
      // What was typed stays, so nothing is lost when the AI is away.
      if (mounted) {
        if (_controller.text.trim().isEmpty) _controller.text = message;
        setState(() => _error = prepErrorMessage(error));
      }
    } finally {
      if (mounted) {
        setState(() {
          _busy = false;
          _pending = null;
        });
        _toBottom();
      }
    }
  }

  Future<void> _toggleDictation() async {
    if (_listening) return _stopDictation();
    _beforeDictation = _controller.text;
    setState(() => _listening = true);
    await _voice.start((transcript) {
      if (!mounted) return;
      final prefix = _beforeDictation.trim().isEmpty ? '' : '${_beforeDictation.trim()} ';
      _controller.value = TextEditingValue(text: '$prefix$transcript', selection: TextSelection.collapsed(offset: prefix.length + transcript.length));
    });
  }

  Future<void> _stopDictation() async {
    if (!_listening) return;
    await _voice.stop();
    if (mounted) setState(() => _listening = false);
  }

  Future<void> _clear() async {
    try {
      await widget.api.clearAssistant();
      if (mounted) setState(() => _messages = []);
    } catch (error) {
      if (mounted) setState(() => _error = prepErrorMessage(error));
    }
  }

  /// Where an action's result is, when the phone has that page.
  void _open(AssistantAction action) {
    final nav = Provider.of<NavController?>(context, listen: false);
    switch (action.page) {
      case 'interview-prep' when action.id != null:
        openPrep(context, action.id!);
      case 'calendar':
        Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const CalendarScreen()));
      case 'learn-lesson' when action.id != null:
        final learn = Provider.of<LearnHub?>(context, listen: false)?.learn;
        final slash = action.id!.indexOf('/');
        if (learn != null) openPluginLesson(context, learn, slash < 0 ? action.id! : action.id!.substring(0, slash), slash < 0 ? null : action.id!.substring(slash + 1));
      case 'today':
        nav?.select(tabToday);
        Navigator.of(context).popUntil((route) => route.isFirst);
      case 'interviews' || 'interview-preps' || 'practice':
        nav?.openInterviews();
        Navigator.of(context).popUntil((route) => route.isFirst);
      case 'learn' || 'review' || 'study':
        nav?.openStudy();
        Navigator.of(context).popUntil((route) => route.isFirst);
    }
  }

  static bool canOpen(AssistantAction a) =>
      a.page != null && const {'interview-prep', 'calendar', 'learn-lesson', 'today', 'interviews', 'interview-preps', 'practice', 'learn', 'review', 'study'}.contains(a.page) && (a.page != 'interview-prep' && a.page != 'learn-lesson' || a.id != null);

  /// Confirms (runs) or cancels one proposal; the message comes back with
  /// its outcome. A page to open is opened once confirmed.
  Future<void> _decide(AssistantMessage message, int index, bool confirm) async {
    if (_deciding != null) return;
    setState(() {
      _deciding = '${message.id}:$index';
      _error = null;
    });
    try {
      final updated = await widget.api.decideAssistantAction(message.id, index, confirm: confirm);
      if (!mounted) return;
      setState(() => _messages = [for (final m in _messages) m.id == updated.id ? updated : m]);
      final action = index < updated.actions.length ? updated.actions[index] : null;
      if (confirm && action != null && action.ok && action.navigate && canOpen(action)) _open(action);
    } catch (error) {
      if (mounted) setState(() => _error = prepErrorMessage(error));
    } finally {
      if (mounted) setState(() => _deciding = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Ask Offerpath'),
        actions: [
          if (_messages.isNotEmpty) TextButton(onPressed: _busy ? null : _clear, child: const Text('New chat')),
        ],
      ),
      body: Column(children: [
        Expanded(
          child: _loading
              ? const Center(child: CircularProgressIndicator())
              : ListView(
                  controller: _scroll,
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                  children: [
                    if (_messages.isEmpty && _pending == null) ...[
                      Text(
                        'Ask anything while you study: explain an idea, quiz you, or add a topic to today. It uses your laptop\'s Claude, or your own AI key when the laptop is off.',
                        style: TextStyle(fontSize: 13.5, color: tone.muted, height: 1.5),
                      ),
                      const SizedBox(height: 12),
                      for (final e in _examples)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: OutlinedButton(
                            style: OutlinedButton.styleFrom(alignment: Alignment.centerLeft, padding: const EdgeInsets.all(12)),
                            onPressed: () => _send(e),
                            child: Text(e, style: TextStyle(color: tone.body)),
                          ),
                        ),
                    ],
                    for (final m in _messages) _Bubble(message: m, onOpen: _open, onDecide: (i, confirm) => _decide(m, i, confirm), deciding: _deciding, noCode: widget.page == lessonAssistantPage),
                    if (_pending != null) ...[
                      _Bubble(message: AssistantMessage(id: 'pending', fromUser: true, content: _pending!), onOpen: _open),
                      const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: LinearProgressIndicator()),
                    ],
                    if (_messages.isNotEmpty && _pending == null && !_busy)
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Wrap(spacing: 6, runSpacing: 6, children: [
                          for (final q in const ['What\'s left today?', 'Next question', 'Explain that more simply'])
                            ActionChip(label: Text(q), onPressed: () => _send(q)),
                        ]),
                      ),
                    if (_error != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_error!, style: TextStyle(color: tone.fail, fontSize: 13, height: 1.4))),
                  ],
                ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 6, 12, 10),
            child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              if (_voiceReady)
                IconButton(
                  onPressed: _busy ? null : _toggleDictation,
                  icon: Icon(_listening ? Icons.stop_circle_outlined : Icons.mic_none),
                  color: _listening ? tone.accent : tone.muted,
                  tooltip: _listening ? 'Stop dictating' : 'Speak',
                ),
              Expanded(
                child: TextField(
                  controller: _controller,
                  minLines: 1,
                  maxLines: 5,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: InputDecoration(hintText: _listening ? 'Listening…' : 'Ask, or tell it what to do', isDense: true),
                ),
              ),
              IconButton(onPressed: _busy ? null : () => _send(_controller.text), icon: const Icon(Icons.send), tooltip: 'Send'),
            ]),
          ),
        ),
      ]),
    );
  }
}

class _Bubble extends StatelessWidget {
  const _Bubble({required this.message, required this.onOpen, this.onDecide, this.deciding, this.noCode = false});

  final AssistantMessage message;
  final ValueChanged<AssistantAction> onOpen;

  /// Confirm (true) or cancel (false) the proposal at an index.
  final void Function(int index, bool confirm)? onDecide;

  /// The proposal being decided right now (`messageId:index`).
  final String? deciding;

  /// Opened from a lesson: the tutor policy holds, so code blocks are removed.
  final bool noCode;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    if (message.fromUser) {
      return Align(
        alignment: Alignment.centerRight,
        child: Container(
          margin: const EdgeInsets.only(bottom: 10, left: 40),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(color: tone.raised, borderRadius: BorderRadius.circular(12)),
          child: Text(message.content, style: TextStyle(fontSize: 14, color: tone.strong, height: 1.45)),
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SimpleMarkdown(noCode ? stripCodeBlocks(message.content) : message.content, fontSize: 14.5),
        for (final (i, a) in message.actions.indexed)
          if (a.isProposed)
            _Proposal(action: a, busy: deciding == '${message.id}:$i', onDecide: onDecide == null || deciding != null ? null : (confirm) => onDecide!(i, confirm))
          else
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Row(children: [
                Icon(a.isCancelled ? Icons.block : (a.ok ? Icons.check_circle : Icons.error_outline), size: 16, color: a.isCancelled ? tone.muted : (a.ok ? LearnTone.pass : tone.fail)),
                const SizedBox(width: 6),
                Expanded(child: Text(a.summary, style: TextStyle(fontSize: 13, color: tone.body))),
                if (a.ok && !a.isCancelled && _AssistantPageState.canOpen(a)) TextButton(onPressed: () => onOpen(a), child: const Text('Open')),
              ]),
            ),
      ]),
    );
  }
}

/// A proposed action: what it will do, and Confirm / Cancel (Open / Cancel
/// for a page to open). Nothing runs until the user confirms.
class _Proposal extends StatelessWidget {
  const _Proposal({required this.action, required this.busy, required this.onDecide});

  final AssistantAction action;
  final bool busy;
  final ValueChanged<bool>? onDecide;

  @override
  Widget build(BuildContext context) {
    final tone = LearnTone.of(context);
    return Container(
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: tone.card, border: Border.all(color: tone.accent.withValues(alpha: 0.4)), borderRadius: BorderRadius.circular(14)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(action.isNavigation ? 'Open this?' : 'Confirm this change', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: tone.accent)),
          const SizedBox(height: 4),
          Text(action.summary, style: TextStyle(fontSize: 14, color: tone.strong, height: 1.4)),
          const SizedBox(height: 10),
          Row(children: [
            Expanded(
              child: FilledButton(
                onPressed: onDecide == null ? null : () => onDecide!(true),
                child: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : Text(action.isNavigation ? 'Open' : 'Confirm'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(child: OutlinedButton(onPressed: onDecide == null ? null : () => onDecide!(false), child: const Text('Cancel'))),
          ]),
        ],
      ),
    );
  }
}
