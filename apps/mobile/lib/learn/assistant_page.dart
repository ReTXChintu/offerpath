import 'package:flutter/material.dart';

import '../models/assistant.dart';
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
/// or the user's own AI key when the laptop is away, and says what it did.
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
      final added = await widget.api.askAssistant(message, page: widget.page, screen: widget.screen);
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

  void _open(AssistantAction action) {
    if (action.page == 'interview-prep' && action.id != null) {
      openPrep(context, action.id!);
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
                    for (final m in _messages) _Bubble(message: m, onOpen: _open, noCode: widget.page == lessonAssistantPage),
                    if (_pending != null) ...[
                      _Bubble(message: AssistantMessage(id: 'pending', fromUser: true, content: _pending!), onOpen: _open),
                      const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: LinearProgressIndicator()),
                    ],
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
  const _Bubble({required this.message, required this.onOpen, this.noCode = false});

  final AssistantMessage message;
  final ValueChanged<AssistantAction> onOpen;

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
        for (final a in message.actions)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Row(children: [
              Icon(a.ok ? Icons.check_circle : Icons.error_outline, size: 16, color: a.ok ? LearnTone.pass : tone.fail),
              const SizedBox(width: 6),
              Expanded(child: Text(a.summary, style: TextStyle(fontSize: 13, color: tone.body))),
              if (a.ok && a.page == 'interview-prep' && a.id != null) TextButton(onPressed: () => onOpen(a), child: const Text('Open')),
            ]),
          ),
      ]),
    );
  }
}
