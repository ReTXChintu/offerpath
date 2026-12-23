import 'dart:async';
import 'dart:isolate';
import 'dart:typed_data';

import 'package:sherpa_onnx/sherpa_onnx.dart' as sherpa;

import 'voice_math.dart';

/// Turns speech into a speaker embedding: a vector that is close (cosine)
/// for the same voice and far for different ones. On the phone it's
/// sherpa-onnx with the WeSpeaker model the app downloads
/// ([SherpaSpeakerEmbedder]); tests use a fake, so they never load the
/// native library.
abstract interface class SpeakerEmbedder {
  /// The embedding of [samples16k]: mono, 16 kHz, in [-1, 1].
  Future<Float32List> embed(Float32List samples16k);

  Future<void> dispose();
}

/// Makes a [SpeakerEmbedder] for the model file at [modelPath].
typedef SpeakerEmbedderFactory = SpeakerEmbedder Function(String modelPath);

/// [SpeakerEmbedderFactory] on sherpa-onnx.
SpeakerEmbedder sherpaSpeakerEmbedder(String modelPath) =>
    SherpaSpeakerEmbedder(modelPath);

/// How many voice examples a session keeps per person (the oldest learned
/// ones go first).
const liveMaxExamples = 24;

/// A turn's verdict, and its embedding (the windows' average) for learning
/// from it.
typedef TurnJudgement = ({SpeakerVerdict verdict, Float32List? embedding});

/// The user's voiceprint and how to compare a turn with it, for one session.
class LiveVoice {
  LiveVoice({
    required this.embedder,
    required List<double> voiceprint,
    required this.threshold,
    List<List<double>> examples = const [],
  }) : voiceprint = l2Normalize(voiceprint) {
    userExamples.add(this.voiceprint);
    for (final e in examples) {
      if (e.length == voiceprint.length) userExamples.add(l2Normalize(e));
    }
  }

  final SpeakerEmbedder embedder;

  /// Normalised.
  final Float32List voiceprint;

  /// At or above it, a turn is the user's.
  final double threshold;

  /// The voiceprint and the user's examples (each enrolment take, plus the
  /// session's corrections), normalised.
  final List<Float32List> userExamples = [];

  /// The partner's examples, normalised. They live only here, never on the
  /// server.
  final List<Float32List> partnerExamples = [];

  /// The partner read the sentence at the start.
  bool partnerRecorded = false;

  /// Interviewer turns learned from (without a recording).
  int learnedPartnerTurns = 0;

  /// A correction said a turn was the interviewer's.
  bool _partnerCorrected = false;

  /// The partner's voice is known well enough to compare with: they read
  /// the sentence, a correction named one of their turns, or two clear turns
  /// were learned.
  bool get knowsPartner =>
      partnerExamples.isNotEmpty &&
      (partnerRecorded || _partnerCorrected || learnedPartnerTurns >= 2);

  /// How similar [samples16k] is to the user's voice (cosine with the
  /// voiceprint, -1 to 1).
  Future<double> similarity(Float32List samples16k) async =>
      cosineSimilarity(await embedder.embed(samples16k), voiceprint);

  /// An embedding's best similarity with the user's examples.
  double userScore(List<double> embedding) =>
      bestSimilarity(embedding, userExamples);

  /// An embedding's best similarity with the partner's examples; null while
  /// their voice isn't known.
  double? partnerScore(List<double> embedding) =>
      knowsPartner ? bestSimilarity(embedding, partnerExamples) : null;

  /// The embeddings of the speech windows ([speechWindows]), one at a time.
  Future<List<Float32List>> windowEmbeddings(Float32List samples16k) async {
    final out = <Float32List>[];
    for (final window in speechWindows(samples16k)) {
      out.add(await embedder.embed(window));
    }
    return out;
  }

  /// Each speech window's best similarity with the user's voice.
  Future<List<double>> windowSimilarities(Float32List samples16k) async => [
    for (final e in await windowEmbeddings(samples16k)) userScore(e),
  ];

  /// Whose turn [samples16k] is ([judgeTurn]), with its scores and
  /// embedding (the windows' average, for learning from it).
  Future<TurnJudgement> judge(Float32List samples16k) async {
    final embeddings = await windowEmbeddings(samples16k);
    final verdict = judgeTurn([
      for (final e in embeddings)
        (user: userScore(e), partner: partnerScore(e)),
    ], threshold);
    return (
      verdict: verdict,
      embedding: embeddings.isEmpty ? null : averageVoiceprint(embeddings),
    );
  }

  /// Whether a turn is all the user's voice.
  Future<bool> isUsers(Float32List samples16k) async =>
      (await judge(samples16k)).verdict.interviewee;

  /// The examples a recording gives: each speech window's embedding and the
  /// whole one's.
  Future<List<Float32List>> examplesOf(Float32List samples16k) async {
    final windows = await windowEmbeddings(samples16k);
    final whole = await embedder.embed(samples16k);
    return [
      for (final e in [...windows, whole]) l2Normalize(e),
    ];
  }

  /// The partner read the sentence: their examples replace any learned ones.
  void setPartner(List<List<double>> examples) {
    partnerExamples
      ..clear()
      ..addAll([
        for (final e
            in examples.length > liveMaxExamples
                ? examples.sublist(examples.length - liveMaxExamples)
                : examples)
          l2Normalize(e),
      ]);
    partnerRecorded = partnerExamples.isNotEmpty;
  }

  /// Learns from a turn judged the interviewer's with confidence (only
  /// without a recording).
  void learnPartner(List<double> embedding) {
    if (partnerRecorded) return;
    _push(partnerExamples, l2Normalize(embedding));
    learnedPartnerTurns++;
  }

  /// A correction: that turn was the interviewer's.
  void addPartnerExample(List<double> embedding) {
    _push(partnerExamples, l2Normalize(embedding));
    _partnerCorrected = true;
  }

  /// A correction: that turn was the user's. The voiceprint itself always
  /// stays.
  void addUserExample(List<double> embedding) {
    userExamples.add(l2Normalize(embedding));
    if (userExamples.length > liveMaxExamples + 1) userExamples.removeAt(1);
  }

  Future<void> dispose() => embedder.dispose();

  static void _push(List<Float32List> list, Float32List item) {
    list.add(item);
    if (list.length > liveMaxExamples) list.removeAt(0);
  }
}

/// sherpa-onnx's speaker embedding extractor in its own isolate, so a
/// turn's few hundred milliseconds of work never block the UI. The isolate
/// starts (and loads the model) on the first [embed].
class SherpaSpeakerEmbedder implements SpeakerEmbedder {
  SherpaSpeakerEmbedder(this.modelPath, {this.numThreads = 2});

  final String modelPath;
  final int numThreads;
  Future<_EmbedWorker>? _worker;
  bool _disposed = false;

  @override
  Future<Float32List> embed(Float32List samples16k) async {
    if (_disposed) throw StateError('The voice model was closed.');
    final starting = _worker ??= _EmbedWorker.spawn(modelPath, numThreads);
    final _EmbedWorker worker;
    try {
      worker = await starting;
    } catch (_) {
      // Let the next call try again.
      if (identical(_worker, starting)) _worker = null;
      rethrow;
    }
    if (_disposed) {
      worker.close();
      throw StateError('The voice model was closed.');
    }
    return worker.embed(samples16k);
  }

  @override
  Future<void> dispose() async {
    _disposed = true;
    final starting = _worker;
    _worker = null;
    if (starting == null) return;
    try {
      (await starting).close();
    } catch (_) {}
  }
}

/// One isolate holding a loaded extractor; requests are answered in order.
class _EmbedWorker {
  _EmbedWorker._(this._isolate, this._commands, this._port);

  final Isolate _isolate;
  final SendPort _commands;
  final RawReceivePort _port;
  final Map<int, Completer<Float32List>> _pending = {};
  int _next = 0;
  bool _closed = false;

  static Future<_EmbedWorker> spawn(String modelPath, int numThreads) async {
    final port = RawReceivePort();
    final ready = Completer<SendPort>();
    _EmbedWorker? worker;
    port.handler = (Object? message) {
      final w = worker;
      if (w != null) {
        w._onMessage(message);
      } else if (message is SendPort) {
        ready.complete(message);
      } else if (!ready.isCompleted) {
        ready.completeError(
          StateError(
            message is String ? message : "The voice model didn't load.",
          ),
        );
      }
    };
    final Isolate isolate;
    try {
      isolate = await Isolate.spawn(
        _embedMain,
        (port.sendPort, modelPath, numThreads),
        onExit: port.sendPort,
        onError: port.sendPort,
        debugName: 'speaker-embedder',
      );
    } catch (_) {
      port.close();
      rethrow;
    }
    try {
      final commands = await ready.future;
      return worker = _EmbedWorker._(isolate, commands, port);
    } catch (_) {
      port.close();
      isolate.kill(priority: Isolate.immediate);
      rethrow;
    }
  }

  Future<Float32List> embed(Float32List samples) {
    if (_closed) return Future.error(StateError('The voice model was closed.'));
    final id = _next++;
    final done = Completer<Float32List>();
    _pending[id] = done;
    _commands.send((id, samples));
    return done.future;
  }

  void _onMessage(Object? message) {
    if (message case (
      final int id,
      final Float32List? embedding,
      final String? error,
    )) {
      final done = _pending.remove(id);
      if (done == null) return;
      if (embedding != null && embedding.isNotEmpty) {
        done.complete(embedding);
      } else {
        done.completeError(StateError(error ?? 'No embedding.'));
      }
      return;
    }
    // The isolate exited (null) or failed ([error, stack]).
    _failAll(StateError("The voice model stopped: $message"));
    _closed = true;
    _port.close();
  }

  void _failAll(Object error) {
    for (final done in _pending.values) {
      done.completeError(error);
    }
    _pending.clear();
  }

  void close() {
    if (_closed) return;
    _closed = true;
    _commands.send('close');
    _failAll(StateError('The voice model was closed.'));
    _port.close();
    // It exits on its own after freeing the model; this is a backstop.
    Timer(const Duration(seconds: 5), () => _isolate.kill());
  }
}

/// The isolate: loads the model, then answers `(id, samples)` with
/// `(id, embedding, error)` until it's sent anything else.
void _embedMain((SendPort, String, int) args) {
  final (reply, modelPath, numThreads) = args;
  final sherpa.SpeakerEmbeddingExtractor extractor;
  try {
    sherpa.initBindings();
    extractor = sherpa.SpeakerEmbeddingExtractor(
      config: sherpa.SpeakerEmbeddingExtractorConfig(
        model: modelPath,
        numThreads: numThreads,
        debug: false,
      ),
    );
  } catch (error) {
    reply.send("The voice model didn't load: $error");
    return;
  }
  final commands = ReceivePort();
  reply.send(commands.sendPort);
  commands.listen((message) {
    if (message case (final int id, final Float32List samples)) {
      try {
        final stream = extractor.createStream();
        try {
          stream.acceptWaveform(
            samples: samples,
            sampleRate: speakerSampleRate,
          );
          stream.inputFinished();
          if (!extractor.isReady(stream)) {
            reply.send((id, null, 'Too short to recognise.'));
          } else {
            reply.send((id, extractor.compute(stream), null));
          }
        } finally {
          stream.free();
        }
      } catch (error) {
        reply.send((id, null, '$error'));
      }
      return;
    }
    extractor.free();
    commands.close();
  });
}
