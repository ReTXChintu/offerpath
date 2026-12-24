import 'dart:io';

import 'package:path_provider/path_provider.dart';
import 'package:record/record.dart';

/// A spoken answer, recorded to a short file and sent once to the API to be
/// written down (`POST /interview-preps/speech/transcribe`, the user's
/// OpenAI key). The file is deleted as soon as it has been read.
class RecordedAnswer {
  const RecordedAnswer(this.bytes, this.mimeType);
  final List<int> bytes;
  final String mimeType;
}

/// Behind an interface so pages are testable without a microphone.
abstract interface class AnswerRecorder {
  /// Starts recording; false when the microphone can't be used.
  Future<bool> start();

  /// Stops and returns the recording; null when nothing was recorded.
  Future<RecordedAnswer?> stop();

  Future<void> dispose();
}

class PlatformAnswerRecorder implements AnswerRecorder {
  PlatformAnswerRecorder({AudioRecorder? recorder}) : _recorder = recorder ?? AudioRecorder();

  final AudioRecorder _recorder;
  String? _path;

  @override
  Future<bool> start() async {
    if (!await _recorder.hasPermission()) return false;
    final dir = await getTemporaryDirectory();
    _path = '${dir.path}${Platform.pathSeparator}offerpath-explain-${DateTime.now().millisecondsSinceEpoch}.m4a';
    await _recorder.start(const RecordConfig(encoder: AudioEncoder.aacLc, sampleRate: 16000, numChannels: 1, bitRate: 48000), path: _path!);
    return true;
  }

  @override
  Future<RecordedAnswer?> stop() async {
    final path = await _recorder.stop() ?? _path;
    _path = null;
    if (path == null) return null;
    final file = File(path);
    try {
      if (!await file.exists()) return null;
      final bytes = await file.readAsBytes();
      return bytes.isEmpty ? null : RecordedAnswer(bytes, 'audio/mp4');
    } finally {
      try {
        await file.delete();
      } catch (_) {
        // A temporary file; the system clears it anyway.
      }
    }
  }

  @override
  Future<void> dispose() => _recorder.dispose();
}

/// Deterministic stand-in for tests.
class FakeAnswerRecorder implements AnswerRecorder {
  FakeAnswerRecorder({this.allowed = true, this.bytes = const [1, 2, 3]});

  final bool allowed;
  final List<int> bytes;
  bool recording = false;

  @override
  Future<bool> start() async {
    recording = allowed;
    return allowed;
  }

  @override
  Future<RecordedAnswer?> stop() async {
    final was = recording;
    recording = false;
    return was ? RecordedAnswer(bytes, 'audio/mp4') : null;
  }

  @override
  Future<void> dispose() async {}
}
