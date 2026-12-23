import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/foundation.dart';

import '../learn/live/pcm_ring_buffer.dart';
import '../learn/live/realtime_client.dart';
import '../learn/live/speaker_embedder.dart';
import '../learn/live/voice_math.dart';
import '../models/live_practice.dart';
import '../services/api_client.dart';

/// What the screen says when the microphone permission is refused.
const liveMicDeniedMessage =
    "Offerpath can't use the microphone. Allow it in your phone's settings "
    '(Apps → Offerpath → Permissions), or type a question below.';

/// What the screen says when the phone can't tell the user's voice apart.
const liveVoiceHint = 'Set up your voice so only the interviewer gets answers';

/// A turn shorter than this is too short to tell whose voice it is: the
/// interviewer's, unless its transcript is only filler ("yes", "okay").
const liveMinCheckedTurn = Duration(seconds: 1);

/// How long a short turn waits for its transcript, to tell filler from a
/// question.
const liveFillerWait = Duration(milliseconds: 2500);

/// A turn judged the interviewer's with confidence teaches the partner's
/// voice when it's at least this long.
const liveLearnPartnerTurn = Duration(seconds: 2);

/// What the interviewer reads so the app learns their voice (about 6 s).
const partnerSentence =
    "Thanks for coming in today. Let's start with a short introduction, and "
    "then tell me about a project you're proud of.";

/// The interviewer's reading stops by itself after this.
const partnerMaxDuration = Duration(seconds: 8);

/// Where reading the interviewer's voice is.
enum PartnerStep { offer, recording, processing, done, skipped }

/// Loads what a session needs to recognise the user's voice; null when it
/// can't (then every turn is answered).
typedef LiveVoiceLoader = Future<LiveVoice?> Function();

/// The connection to OpenAI Realtime.
enum LiveConnection { offline, connecting, connected, reconnecting }

/// One spoken turn's voice check, by OpenAI's item id.
class _TurnCheck {
  _TurnCheck(this.connectionNo);

  int? startMs;
  int? endMs;
  bool committed = false;

  /// Decided (a role, or filler).
  bool decided = false;
  LiveRole? role;
  bool asked = false;

  /// The windows' average embedding, for corrections.
  Float32List? embedding;

  /// The connection it was heard on: its audio item only exists there.
  final int connectionNo;
}

/// The answer asked for and not done yet.
class _AnswerRequest {
  _AnswerRequest(this.id, this.turns, {required this.references});

  final String id;
  final List<LiveTurn> turns;

  /// It referred to audio items (not text).
  final bool references;
}

/// One live-practice session on screen. Listening gets a realtime pass from
/// the API, connects to OpenAI and streams the microphone ~100 ms at a time,
/// keeping the last minute of it. When OpenAI's voice detection ends a turn,
/// the turn's audio is compared with the user's voiceprint: the user's own
/// turns (the interviewee's) are only captioned, and an answer is asked for
/// each of the interviewer's (`docs/live-practice.md`). [conversation] turns
/// OpenAI's events into captions and answer cards, and each finished card is
/// saved as an exchange. A dropped connection is reconnected with a new pass
/// while listening. Also: typed questions, ending and deleting.
class LivePracticeController extends ChangeNotifier {
  LivePracticeController({
    required this.api,
    required this.sessionId,
    LivePracticeView? initial,
    LiveMic? mic,
    RealtimeConnector? connect,
    this._loadVoice,
    this.reconnectDelays = const [
      Duration(seconds: 1),
      Duration(seconds: 2),
      Duration(seconds: 4),
    ],
    this.saveRetryDelays = const [Duration(seconds: 1), Duration(seconds: 3)],
    Duration transcriptWait = liveTranscriptWait,
    this.fillerWait = liveFillerWait,
  }) : view = initial,
       mic = mic ?? PlatformLiveMic(),
       _connector = connect ?? connectRealtimeSocket {
    conversation = LiveConversation(
      onChanged: _notify,
      onFinished: (card) => unawaited(_save(card)),
      onQuestionChanged: (card) => unawaited(_updateQuestion(card)),
      onError: _onRealtimeError,
      checksSpeakers: true,
      transcriptWait: transcriptWait,
    );
  }

  final ApiClient api;
  final String sessionId;
  final LiveMic mic;
  final RealtimeConnector _connector;
  final LiveVoiceLoader? _loadVoice;

  /// Waits between reconnect attempts (the first one is immediate).
  final List<Duration> reconnectDelays;

  /// Waits between attempts to save an exchange.
  final List<Duration> saveRetryDelays;

  /// How long a short turn waits for its transcript.
  final Duration fillerWait;
  late final LiveConversation conversation;

  LivePracticeView? view;

  /// Why the first load failed (nothing to show yet).
  Object? loadError;

  LiveConnection connection = LiveConnection.offline;

  /// The mic is on.
  bool listening = false;

  /// Asking for the permission / connecting / starting the recorder.
  bool startingMic = false;

  /// Why listening couldn't start (permission refused, ...).
  String? micError;

  /// OpenAI's (or the server's) last error, word for word, until dismissed.
  String? banner;

  bool ending = false;

  /// The user's voiceprint and the model to compare turns with it; null
  /// when it isn't set up (then every turn is answered).
  LiveVoice? voice;

  /// The voice has been looked for ([loadVoice]).
  bool voiceChecked = false;
  Future<void>? _voiceLoading;

  /// Typed questions being sent.
  int asking = 0;

  /// The input level, 0 to 1, for a meter.
  final ValueNotifier<double> level = ValueNotifier(0);

  /// The last failed action, for a snack bar ([takeActionError]).
  String? _actionError;

  /// Reading the interviewer's voice at the start (optional).
  PartnerStep partnerStep = PartnerStep.offer;

  /// Why the interviewer's reading can't be used.
  String? partnerError;

  /// How long the interviewer's reading is so far.
  Duration partnerElapsed = Duration.zero;
  final BytesBuilder _partnerAudio = BytesBuilder();
  Timer? _partnerTimer;

  /// The mic was started only for the interviewer's reading.
  bool _partnerMicOnly = false;

  RealtimeSocket? _socket;
  StreamSubscription<String>? _socketSub;
  Future<bool>? _connecting;
  bool _reconnecting = false;

  /// Completes when the running reconnect is over.
  Completer<void>? _reconnectDone;
  StreamSubscription<Uint8List>? _micSub;
  final BytesBuilder _pending = BytesBuilder();

  /// What was sent on this connection, by milliseconds since its first byte.
  final PcmRingBuffer _sentAudio = PcmRingBuffer();

  /// Counts connections, so a voice check that finishes after a reconnect
  /// is dropped.
  int _connectionNo = 0;
  final Map<String, _TurnCheck> _checks = {};

  /// Turns waiting for an answer to be asked for (one answer at a time).
  final List<LiveTurn> _toAnswer = [];

  /// An answer was asked for and isn't done yet.
  bool _answerActive = false;

  /// ... and hasn't started either.
  bool _answerRequested = false;
  _AnswerRequest? _request;
  int _requests = 0;

  /// OpenAI refused a request that referred to audio items: ask with the
  /// transcripts' text instead.
  bool _textOnly = false;
  final Set<Future<void>> _saves = {};
  final Set<Timer> _timers = {};
  bool _disposed = false;
  bool _loading = false;

  bool get isEnded => view?.isEnded ?? false;

  /// Show "set up your voice": it's been looked for and isn't there.
  bool get showVoiceHint => voiceChecked && voice == null;

  /// Cards to show while the session runs, newest first.
  List<LiveCard> get cards => conversation.visibleCards.reversed.toList();

  /// Saved exchanges that aren't on screen as a card already, newest first.
  List<LiveExchange> get earlierExchanges {
    final shown = {
      for (final c in conversation.cards)
        if (c.exchangeId != null) c.exchangeId,
    };
    return (view?.exchanges ?? const <LiveExchange>[])
        .where((e) => !shown.contains(e.id))
        .toList()
        .reversed
        .toList();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  void _apply(LivePracticeView next) {
    if (_disposed) return;
    view = next;
    loadError = null;
    _notify();
  }

  /// The failed action's sentence, once.
  String? takeActionError() {
    final e = _actionError;
    _actionError = null;
    return e;
  }

  void _fail(Object error) {
    _actionError = liveErrorMessage(error);
    _notify();
  }

  void dismissBanner() {
    if (banner == null) return;
    banner = null;
    _notify();
  }

  Future<void> load() async {
    if (_loading || _disposed) return;
    _loading = true;
    try {
      _apply(await api.getLivePractice(sessionId));
    } catch (error) {
      if (view == null) loadError = error;
      _notify();
    } finally {
      _loading = false;
    }
  }

  // -- Your voice -------------------------------------------------------------

  /// Looks for the user's voiceprint (once; [reloadVoice] looks again).
  Future<void> loadVoice() => _voiceLoading ??= _loadVoiceNow();

  Future<void> _loadVoiceNow() async {
    LiveVoice? found;
    try {
      found = await _loadVoice?.call();
    } catch (_) {
      found = null;
    }
    if (_disposed) {
      unawaited(found?.dispose().catchError((Object _) {}));
      return;
    }
    final old = voice;
    voice = found;
    voiceChecked = true;
    if (old != null && !identical(old, found)) {
      unawaited(old.dispose().catchError((Object _) {}));
    }
    _notify();
  }

  /// Looks for the voiceprint again (after the voice setup).
  Future<void> reloadVoice() {
    _voiceLoading = null;
    return loadVoice();
  }

  /// Who spoke each turn, from OpenAI's voice detection events.
  void _route(Map<String, dynamic> e) {
    final itemId = e['item_id'];
    switch (e['type']) {
      case 'input_audio_buffer.speech_started':
        if (itemId is! String) return;
        _checkFor(itemId).startMs = _intOf(e['audio_start_ms']);
      case 'input_audio_buffer.speech_stopped':
        if (itemId is! String) return;
        final check = _checkFor(itemId)..endMs = _intOf(e['audio_end_ms']);
        _classify(itemId, check);
      case 'input_audio_buffer.committed':
        if (itemId is! String) return;
        final check = _checkFor(itemId)..committed = true;
        if (!check.decided && check.endMs == null) {
          // No end of speech was seen: nothing to check.
          _decide(itemId, check, LiveRole.interviewer, LiveTurnReason.short);
        } else {
          _askIfReady(itemId, check);
        }
      case 'response.created':
        _answerRequested = false;
        // Its turns were corrected to the user's before it started: stop it.
        final r = e['response'];
        final id = r is Map ? r['id'] : null;
        for (final card in conversation.cards) {
          if (card.responseId != null && card.responseId == id && card.hidden) {
            _send(cancelResponseEvent(card.responseId!));
          }
        }
      case 'response.done':
        _answerActive = false;
        _answerRequested = false;
        _request = null;
        _askNext();
      case 'error':
        final err = e['error'];
        final code = err is Map ? err['code'] : null;
        final request = _request;
        if (code == 'conversation_already_has_active_response') {
          // Ours was refused: ask again when that one is done.
          if (request != null) {
            _toAnswer.insertAll(0, conversation.withdrawExpected(request.id));
          }
          _request = null;
          _answerActive = true;
          _answerRequested = false;
        } else if (_answerRequested && request != null) {
          // The request itself failed; don't wait for it.
          final turns = conversation.withdrawExpected(request.id);
          _answerActive = false;
          _answerRequested = false;
          _request = null;
          if (request.references && !_textOnly) {
            // OpenAI didn't take the reference to the audio: ask again with
            // the words.
            _textOnly = true;
            banner = null;
            _toAnswer.insertAll(0, turns);
          }
          _askNext();
        }
    }
  }

  static int? _intOf(Object? v) => v is num ? v.toInt() : null;

  _TurnCheck _checkFor(String itemId) {
    final known = _checks[itemId];
    if (known != null) return known;
    if (_checks.length > 200) _checks.remove(_checks.keys.first);
    return _checks[itemId] = _TurnCheck(_connectionNo);
  }

  /// Compares the turn's audio with the voices. Too short to check: filler
  /// isn't answered, anything else is the interviewer's. Not in the buffer,
  /// or no voiceprint: the interviewer's.
  void _classify(String itemId, _TurnCheck check) {
    if (check.decided) return;
    final voice = this.voice;
    final start = check.startMs, end = check.endMs;
    if (start != null &&
        end != null &&
        end - start < liveMinCheckedTurn.inMilliseconds) {
      _checkShort(itemId, check);
      return;
    }
    if (voice == null || start == null || end == null) {
      _decide(
        itemId,
        check,
        LiveRole.interviewer,
        voice == null ? LiveTurnReason.noVoice : LiveTurnReason.short,
      );
      return;
    }
    final pcm = _sentAudio.slice(start, end);
    if (pcm == null) {
      _decide(itemId, check, LiveRole.interviewer, LiveTurnReason.short);
      return;
    }
    final connectionNo = _connectionNo;
    unawaited(() async {
      var role = LiveRole.interviewer;
      double? score;
      double? partnerScore;
      var scored = false;
      try {
        // Window by window, so a turn where both spoke is the interviewer's.
        final judged = await voice.judge(
          speakerSamples(pcm, fromRate: realtimeSampleRate),
        );
        final verdict = judged.verdict;
        if (verdict.interviewee) role = LiveRole.interviewee;
        score = verdict.score;
        partnerScore = verdict.partnerScore;
        scored = true;
        check.embedding = judged.embedding;
        // Clearly the other voice: it teaches the partner's voice (when they
        // didn't read).
        final embedding = judged.embedding;
        if (verdict.confident &&
            embedding != null &&
            end - start >= liveLearnPartnerTurn.inMilliseconds) {
          voice.learnPartner(embedding);
        }
      } catch (_) {
        // Can't tell: answer it.
      }
      if (_disposed || connectionNo != _connectionNo) return;
      _decide(
        itemId,
        check,
        role,
        LiveTurnReason.voice,
        score: score,
        partnerScore: partnerScore,
        setScores: scored,
      );
    }());
  }

  /// A short turn: filler ("yes", "okay", "hmm") isn't answered; anything
  /// else is the interviewer's.
  void _checkShort(String itemId, _TurnCheck check) {
    final turn = conversation.turn(itemId);
    if (turn == null) return;
    final connectionNo = _connectionNo;
    unawaited(
      conversation.whenTranscribed([turn], fillerWait).then((_) {
        if (_disposed || connectionNo != _connectionNo || check.decided) {
          return;
        }
        if (turn.done && isFillerTranscript(turn.text)) {
          _decide(itemId, check, null, LiveTurnReason.filler);
        } else {
          _decide(itemId, check, LiveRole.interviewer, LiveTurnReason.short);
        }
      }),
    );
  }

  void _decide(
    String itemId,
    _TurnCheck check,
    LiveRole? role,
    LiveTurnReason reason, {
    double? score,
    double? partnerScore,
    bool setScores = false,
  }) {
    if (check.decided) return;
    check
      ..decided = true
      ..role = role;
    conversation.setRole(
      itemId,
      role,
      reason,
      score: score,
      partnerScore: partnerScore,
      setScores: setScores,
    );
    _askIfReady(itemId, check);
  }

  /// The interviewer's turn is in the conversation: ask for its answer.
  void _askIfReady(String itemId, _TurnCheck check) {
    if (check.asked || !check.committed || check.role != LiveRole.interviewer) {
      return;
    }
    check.asked = true;
    final turn = conversation.turn(itemId);
    if (turn != null) _ask(turn);
  }

  /// Asks for an answer to [turn], or queues it while one is being written.
  void _ask(LiveTurn turn) {
    if (!_toAnswer.contains(turn)) _toAnswer.add(turn);
    _askNext();
  }

  /// Asks for one answer to the queued turns (together: a question said in
  /// two parts gets one answer), with the last answers as context.
  void _askNext() {
    if (_answerActive || _toAnswer.isEmpty || _socket == null) return;
    final turns = _toAnswer
        .where((t) => t.role == LiveRole.interviewer)
        .toList();
    _toAnswer.clear();
    if (turns.isEmpty) return;
    _answerActive = true;
    _answerRequested = true;
    if (_textOnly && turns.any((t) => !t.done)) {
      // Asking with the words: wait for them first.
      final connectionNo = _connectionNo;
      unawaited(
        conversation.whenTranscribed(turns, liveTranscriptWait).then((_) {
          if (_disposed || connectionNo != _connectionNo) return;
          _sendRequest(turns);
        }),
      );
      return;
    }
    _sendRequest(turns);
  }

  void _sendRequest(List<LiveTurn> turns) {
    final inputs = <AnswerInput>[];
    var references = false;
    for (final t in turns) {
      final itemId = t.itemId;
      final check = itemId == null ? null : _checks[itemId];
      if (itemId != null &&
          check != null &&
          check.connectionNo == _connectionNo &&
          !_textOnly) {
        inputs.add(AnswerInput.item(itemId));
        references = true;
      } else if (t.text.trim().isNotEmpty) {
        // Typed, from an older connection, or OpenAI refused references.
        inputs.add(AnswerInput.text(t.text.trim()));
      }
    }
    if (inputs.isEmpty || _socket == null) {
      _answerActive = false;
      _answerRequested = false;
      _askNext();
      return;
    }
    final id = 'a${++_requests}';
    _request = _AnswerRequest(id, turns, references: references);
    conversation.expectAnswer(id, turns);
    _send(answerRequestEvent(id, inputs, answerContext(conversation.answered)));
  }

  /// A new connection: new milliseconds, nothing pending. Checks stay
  /// (corrections need them).
  void _resetTurns() {
    _connectionNo++;
    _sentAudio.reset();
    _toAnswer.clear();
    _answerActive = false;
    _answerRequested = false;
    _request = null;
  }

  void _onMessage(String raw) {
    Object? decoded;
    try {
      decoded = jsonDecode(raw);
    } catch (_) {
      return;
    }
    if (decoded is! Map) return;
    final event = decoded.cast<String, dynamic>();
    conversation.handleEvent(event);
    if (!_disposed) _route(event);
  }

  // -- Connection -------------------------------------------------------------

  /// A pass from the API, then the socket. Throws when either fails.
  Future<void> _open() async {
    final pass = await api.livePracticeRealtime(sessionId);
    if (_disposed) return;
    final socket = await _connector(Uri.parse(pass.url), {
      'Authorization': 'Bearer ${pass.clientSecret}',
    });
    if (_disposed) {
      unawaited(socket.close());
      return;
    }
    _resetTurns();
    _socket = socket;
    _socketSub = socket.messages.listen(
      _onMessage,
      onError: (Object _) {},
      onDone: () => _onClosed(socket),
    );
    connection = LiveConnection.connected;
    _notify();
  }

  Future<bool> _ensureConnected() async {
    // A reconnect is running: wait for it rather than open a second socket.
    final reconnect = _reconnectDone;
    if (reconnect != null) await reconnect.future;
    if (_socket != null) return true;
    return _connecting ??= _connectFirst().whenComplete(
      () => _connecting = null,
    );
  }

  Future<bool> _connectFirst() async {
    connection = LiveConnection.connecting;
    _notify();
    try {
      await _open();
      return _socket != null;
    } catch (error) {
      _connectFailed(error);
      return false;
    }
  }

  void _connectFailed(Object error) {
    connection = LiveConnection.offline;
    banner = _connectError(error);
    // The session ended elsewhere: show it as ended.
    if (error is ApiException && error.status == 409) unawaited(load());
    _notify();
  }

  static String _connectError(Object error) {
    if (error is ApiException) return liveErrorMessage(error);
    return "Couldn't connect to OpenAI: $error";
  }

  /// Retrying won't help: no key, ended, not found, ...
  static bool _fatal(Object error) =>
      error is ApiException && error.status >= 400 && error.status < 500;

  /// The socket closed. Expected when this side closed it; otherwise
  /// reconnect while listening.
  void _onClosed(RealtimeSocket socket) {
    if (!identical(socket, _socket) || _disposed) return;
    _socket = null;
    _socketSub = null;
    if (listening) {
      unawaited(_reconnect());
    } else {
      conversation.interrupt();
      connection = LiveConnection.offline;
      _notify();
    }
  }

  void _closeSocket() {
    final socket = _socket;
    _socket = null;
    _resetTurns();
    unawaited(_socketSub?.cancel());
    _socketSub = null;
    if (socket != null) unawaited(socket.close());
    connection = LiveConnection.offline;
  }

  /// A new pass and a new socket, a few times with a growing wait. The cards
  /// stay; an answer cut off midway is kept as it was.
  Future<void> _reconnect() async {
    if (_reconnecting || _disposed) return;
    _reconnecting = true;
    final done = _reconnectDone = Completer<void>();
    _closeSocket();
    conversation.interrupt();
    connection = LiveConnection.reconnecting;
    _notify();
    Object? failure;
    for (var attempt = 0; attempt <= reconnectDelays.length; attempt++) {
      if (attempt > 0) await _sleep(reconnectDelays[attempt - 1]);
      if (_disposed || !listening || isEnded) {
        failure = null;
        break;
      }
      try {
        await _open();
        failure = null;
        break;
      } catch (error) {
        failure = error;
        if (_fatal(error)) break;
      }
    }
    _reconnecting = false;
    _reconnectDone = null;
    done.complete();
    if (_disposed) return;
    if (_socket == null) connection = LiveConnection.offline;
    if (failure != null) {
      _connectFailed(failure);
      await pauseListening();
    }
    _notify();
  }

  void _send(Map<String, Object?> event) {
    _socket?.send(jsonEncode(event));
  }

  void _onRealtimeError(String message, String? code) {
    // An answer was asked for while one was being written: it's asked again
    // when that one is done.
    if (code == 'conversation_already_has_active_response') return;
    final expired =
        code == 'session_expired' ||
        message.toLowerCase().contains('maximum duration');
    if (expired) {
      if (listening) {
        unawaited(_reconnect());
      } else {
        _closeSocket();
        conversation.interrupt();
      }
      return;
    }
    banner = message;
  }

  // -- Microphone -------------------------------------------------------------

  /// Turns the mic on: the permission, a connection, then the audio. Returns
  /// whether it's listening.
  Future<bool> startListening() async {
    if (listening || startingMic || isEnded || _disposed) return listening;
    startingMic = true;
    micError = null;
    _notify();
    try {
      if (!await mic.hasPermission()) {
        micError = liveMicDeniedMessage;
        return false;
      }
      if (_disposed || !await _ensureConnected() || _disposed) return false;
      // Turns are checked against the voiceprint from the first one.
      await loadVoice();
      if (_disposed) return false;
      if (_partnerMicOnly) {
        // The mic is already on for the interviewer's reading: it stays on.
        _partnerMicOnly = false;
      } else {
        final stream = await mic.start();
        if (_disposed) return false;
        _micSub = stream.listen(_onAudio, onError: (Object _) {});
      }
      listening = true;
      return true;
    } catch (error) {
      micError = "Couldn't start the microphone: $error";
      return false;
    } finally {
      startingMic = false;
      _notify();
    }
  }

  void _onAudio(Uint8List chunk) {
    if (partnerStep == PartnerStep.recording) {
      // The interviewer's reading: kept here, never sent to OpenAI.
      _partnerAudio.add(chunk);
      partnerElapsed = Duration(
        milliseconds: _partnerAudio.length ~/ (realtimeSampleRate * 2 ~/ 1000),
      );
      level.value = pcmLevel(chunk);
      _notify();
      return;
    }
    _pending.add(chunk);
    if (_pending.length >= realtimeChunkBytes) _flushAudio();
  }

  /// Sends what's been recorded (whole samples only; an odd byte waits).
  void _flushAudio() {
    var bytes = _pending.takeBytes();
    if (bytes.length.isOdd) {
      _pending.addByte(bytes.last);
      bytes = Uint8List.sublistView(bytes, 0, bytes.length - 1);
    }
    if (bytes.isEmpty) return;
    level.value = pcmLevel(bytes);
    // Not connected (reconnecting): the audio is dropped.
    if (_socket != null) _sendAudio(bytes);
  }

  /// Sends audio and keeps it, so a turn can be cut out of it.
  void _sendAudio(Uint8List bytes) {
    _sentAudio.add(bytes);
    _send(appendAudioEvent(bytes));
  }

  /// Turns the mic off. Speech cut off midway is still answered: a second
  /// of silence lets OpenAI see the end of it.
  Future<void> pauseListening() async {
    if (!listening) return;
    if (partnerStep == PartnerStep.recording) unawaited(stopPartner());
    listening = false;
    _notify();
    final sub = _micSub;
    _micSub = null;
    // Not awaited: no more audio is delivered either way, and the future can
    // belong to another zone.
    unawaited(sub?.cancel());
    try {
      await mic.stop();
    } catch (_) {}
    _flushAudio();
    _pending.clear();
    if (conversation.speech == LiveSpeech.hearing && _socket != null) {
      _sendAudio(Uint8List(realtimeSampleRate * 2));
    }
    if (!_disposed) level.value = 0;
  }

  Future<void> toggleListening() =>
      listening ? pauseListening() : startListening();

  // -- Questions and answers --------------------------------------------------

  /// A typed question, answered like the interviewer's spoken ones. Returns
  /// whether it was sent.
  Future<bool> ask(String text) async {
    final t = text.trim();
    if (t.isEmpty || isEnded || _disposed) return false;
    if (t.length > 2000) {
      _actionError = 'Keep it under 2,000 characters.';
      _notify();
      return false;
    }
    asking++;
    _notify();
    try {
      if (!await _ensureConnected() || _disposed) return false;
      // Sent as the answer's input text; never added to the conversation.
      _ask(conversation.addTyped(t));
      return true;
    } finally {
      asking--;
      _notify();
    }
  }

  Future<void> _save(LiveCard card) {
    // An answer to the user's own words ("That was me") isn't kept.
    if (card.hidden) return Future.value();
    final future = _saveNow(card);
    _saves.add(future);
    return future.whenComplete(() => _saves.remove(future));
  }

  Future<void> _saveNow(LiveCard card) async {
    if (card.save == LiveSaveState.saving || card.save == LiveSaveState.saved) {
      return;
    }
    card
      ..save = LiveSaveState.saving
      ..saveError = null;
    _notify();
    final question = card.question.isEmpty
        ? liveQuestionNotCaptured
        : card.question;
    for (var attempt = 0; ; attempt++) {
      try {
        final exchange = await api.saveLivePracticeExchange(
          sessionId,
          question: question,
          answer: card.answer,
        );
        card
          ..exchangeId = exchange.id
          ..savedQuestion = question
          ..save = LiveSaveState.saved;
        break;
      } catch (error) {
        final ended = error is ApiException && error.status == 409;
        if (ended || _disposed || attempt >= saveRetryDelays.length) {
          card
            ..save = LiveSaveState.failed
            ..saveError = liveErrorMessage(error);
          break;
        }
        await _sleep(saveRetryDelays[attempt]);
      }
    }
    _notify();
    if (card.save != LiveSaveState.saved) return;
    // Corrected or caught up while it was being saved.
    if (card.hidden) {
      await _forget(card);
    } else {
      await _updateQuestion(card);
    }
  }

  /// The question's transcript came after the exchange was saved: the saved
  /// question is put right.
  Future<void> _updateQuestion(LiveCard card) async {
    final question = card.question;
    final exchangeId = card.exchangeId;
    if (card.save != LiveSaveState.saved ||
        exchangeId == null ||
        card.hidden ||
        question.isEmpty ||
        question == card.savedQuestion) {
      return;
    }
    final before = card.savedQuestion;
    card.savedQuestion = question;
    try {
      await api.updateLivePracticeExchange(
        sessionId,
        exchangeId,
        question: question,
      );
    } catch (_) {
      // Best effort: the answer itself is saved.
      if (card.savedQuestion == question) card.savedQuestion = before;
    }
  }

  /// Removes a saved answer to the user's own words.
  Future<void> _forget(LiveCard card) async {
    final id = card.exchangeId;
    if (id == null) return;
    card
      ..exchangeId = null
      ..save = LiveSaveState.none;
    try {
      await api.deleteLivePracticeExchange(sessionId, id);
    } catch (_) {
      // Best effort: it stays in the saved session.
    }
    _notify();
  }

  // -- Corrections ------------------------------------------------------------

  /// "That was the interviewer → answer it": the turn gets an answer (by its
  /// audio on this connection, else by its words), and its voice counts as
  /// the partner's for the rest of the session.
  void markInterviewer(LiveTurn turn) {
    if (isEnded || _disposed) return;
    final itemId = turn.itemId;
    final check = itemId == null ? null : _checks[itemId];
    final embedding = check?.embedding;
    if (embedding != null) voice?.addPartnerExample(embedding);
    if (check != null) {
      check
        ..decided = true
        ..role = LiveRole.interviewer;
    }
    if (itemId != null) {
      conversation.setRole(
        itemId,
        LiveRole.interviewer,
        LiveTurnReason.corrected,
      );
    } else {
      turn.role = LiveRole.interviewer;
    }
    final answered = conversation
        .cardsFor(turn)
        .any((c) => !c.hidden && c.hasAnswer);
    if (answered ||
        _toAnswer.contains(turn) ||
        (_request?.turns.contains(turn) ?? false)) {
      _notify();
      return;
    }
    if (check != null && !check.committed) {
      // Asked for once it's committed.
      _notify();
      return;
    }
    check?.asked = true;
    _ask(turn);
    _notify();
  }

  /// "That was me": the turn isn't answered. An answer being written stops,
  /// one on screen goes (and its saved exchange), and its voice counts as
  /// the user's for the rest of the session.
  void markMine(LiveTurn turn) {
    if (_disposed) return;
    final itemId = turn.itemId;
    final check = itemId == null ? null : _checks[itemId];
    final embedding = check?.embedding;
    if (embedding != null) voice?.addUserExample(embedding);
    if (check != null) {
      check
        ..decided = true
        ..role = LiveRole.interviewee;
    }
    if (itemId != null) {
      conversation.setRole(
        itemId,
        LiveRole.interviewee,
        LiveTurnReason.corrected,
      );
    } else {
      turn.role = LiveRole.interviewee;
    }
    _toAnswer.remove(turn);
    for (final card in conversation.cardsFor(turn)) {
      if (!card.hidden) continue;
      final responseId = card.responseId;
      if (!card.answerDone && responseId != null) {
        _send(cancelResponseEvent(responseId));
      }
      if (card.save == LiveSaveState.saved) unawaited(_forget(card));
    }
    _notify();
  }

  // -- The interviewer's voice ------------------------------------------------

  /// Whether to offer reading the interviewer's voice: the user's voice is
  /// set up and it isn't skipped.
  bool get offersPartner =>
      voice != null && !isEnded && partnerStep != PartnerStep.skipped;

  /// Records the interviewer reading [partnerSentence] (it stops by itself
  /// after [partnerMaxDuration]). Nothing recorded meanwhile goes to OpenAI.
  Future<void> recordPartner() async {
    if (voice == null ||
        partnerStep == PartnerStep.recording ||
        partnerStep == PartnerStep.processing) {
      return;
    }
    partnerError = null;
    _partnerAudio.clear();
    partnerElapsed = Duration.zero;
    partnerStep = PartnerStep.recording;
    _notify();
    if (!listening) {
      try {
        if (!await mic.hasPermission()) {
          partnerStep = PartnerStep.offer;
          partnerError = liveMicDeniedMessage;
          _notify();
          return;
        }
        _partnerMicOnly = true;
        final stream = await mic.start();
        if (_disposed) return;
        _micSub = stream.listen(_onAudio, onError: (Object _) {});
      } catch (error) {
        _partnerMicOnly = false;
        partnerStep = PartnerStep.offer;
        partnerError = "Couldn't start the microphone: $error";
        _notify();
        return;
      }
    }
    if (_disposed) return;
    _partnerTimer = Timer(partnerMaxDuration, () => unawaited(stopPartner()));
  }

  /// Stops the interviewer's reading and learns their voice from it.
  Future<void> stopPartner() async {
    if (partnerStep != PartnerStep.recording) return;
    _partnerTimer?.cancel();
    _partnerTimer = null;
    partnerStep = PartnerStep.processing;
    _notify();
    if (_partnerMicOnly) {
      _partnerMicOnly = false;
      final sub = _micSub;
      _micSub = null;
      unawaited(sub?.cancel());
      try {
        await mic.stop();
      } catch (_) {}
      if (!_disposed) level.value = 0;
    }
    final pcm = _partnerAudio.takeBytes();
    final voice = this.voice;
    final speech = trimSilence(
      speakerSamples(pcm, fromRate: realtimeSampleRate),
    );
    final problem = checkTake(speech, minSeconds: 3);
    if (voice == null || problem != null) {
      partnerStep = PartnerStep.offer;
      partnerError = problem == TakeProblem.tooQuiet
          ? 'That was too quiet. The interviewer should speak at their normal '
                'distance, a little louder.'
          : 'That was too short. Ask the interviewer to read the whole '
                'sentence.';
      _notify();
      return;
    }
    try {
      final examples = await voice.examplesOf(speech);
      if (_disposed) return;
      voice.setPartner(examples);
      partnerStep = PartnerStep.done;
    } catch (error) {
      partnerStep = PartnerStep.offer;
      partnerError = "Couldn't recognise that recording: $error";
    }
    _notify();
  }

  /// Goes on without the interviewer's voice (it's learned from their turns
  /// instead).
  void skipPartner() {
    if (partnerStep == PartnerStep.recording ||
        partnerStep == PartnerStep.processing) {
      return;
    }
    partnerStep = PartnerStep.skipped;
    partnerError = null;
    _notify();
  }

  /// Reads the interviewer's voice again.
  void recordPartnerAgain() {
    if (partnerStep != PartnerStep.done) return;
    partnerStep = PartnerStep.offer;
    _notify();
  }

  /// Tries a failed save again.
  Future<void> retrySave(LiveCard card) {
    if (card.save != LiveSaveState.failed) return Future.value();
    return _save(card);
  }

  /// Stops listening, saves the answers on screen, closes the connection and
  /// ends the session.
  Future<bool> end() async {
    if (ending || isEnded) return false;
    ending = true;
    _notify();
    try {
      await pauseListening();
      conversation.finishAll();
      _closeSocket();
      if (_saves.isNotEmpty) {
        await Future.wait([..._saves])
            .timeout(const Duration(seconds: 15), onTimeout: () => const []);
      }
      _apply(await api.endLivePractice(sessionId));
      return true;
    } catch (error) {
      _fail(error);
      return false;
    } finally {
      ending = false;
      _notify();
    }
  }

  Future<bool> delete() async {
    try {
      await pauseListening();
      _closeSocket();
      await api.deleteLivePractice(sessionId);
      return true;
    } catch (error) {
      _fail(error);
      return false;
    }
  }

  /// A wait that [dispose] cancels.
  Future<void> _sleep(Duration d) {
    final done = Completer<void>();
    late final Timer timer;
    timer = Timer(d, () {
      _timers.remove(timer);
      done.complete();
    });
    _timers.add(timer);
    return done.future;
  }

  @override
  void dispose() {
    _disposed = true;
    _partnerTimer?.cancel();
    for (final t in _timers) {
      t.cancel();
    }
    _timers.clear();
    unawaited(_micSub?.cancel());
    _micSub = null;
    listening = false;
    unawaited(mic.dispose().catchError((Object _) {}));
    _closeSocket();
    unawaited(voice?.dispose().catchError((Object _) {}));
    voice = null;
    conversation.dispose();
    level.dispose();
    super.dispose();
  }
}
