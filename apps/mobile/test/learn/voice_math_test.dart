import 'dart:math' as math;
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:offerpath_mobile/learn/live/speaker_embedder.dart';
import 'package:offerpath_mobile/learn/live/voice_math.dart';

import '../support/fake_voice.dart';

Float32List _sine(int n, double hz, int rate, {double amplitude = 0.5}) =>
    Float32List.fromList([
      for (var i = 0; i < n; i++)
        amplitude * math.sin(2 * math.pi * hz * i / rate),
    ]);

void main() {
  group('resampleLinear', () {
    test('24 kHz to 16 kHz keeps the duration: 3 samples become 2', () {
      expect(resampleLinear(Float32List(24000), 24000, 16000).length, 16000);
      expect(resampleLinear(Float32List(3), 24000, 16000).length, 2);
      expect(resampleLinear(Float32List(0), 24000, 16000), isEmpty);
    });

    test('interpolates between neighbours at the right positions', () {
      // Output i sits at input position 1.5 * i.
      final ramp = Float32List.fromList([0, 1, 2, 3, 4, 5, 6, 7, 8]);
      expect(resampleLinear(ramp, 24000, 16000), [0, 1.5, 3, 4.5, 6, 7.5]);
      final up = resampleLinear(Float32List.fromList([0, 2, 4]), 8000, 16000);
      expect(up, [0, 1, 2, 3, 4, 4]);
    });

    test('a constant stays constant and the same rate is a copy', () {
      final flat = Float32List.fromList(List.filled(300, 0.25));
      expect(
        resampleLinear(flat, 24000, 16000).every((v) => v == 0.25),
        isTrue,
      );
      final same = resampleLinear(flat, 16000, 16000);
      expect(same, flat);
      expect(identical(same, flat), isFalse);
    });

    test('a 440 Hz tone is still 440 Hz at 16 kHz', () {
      final out = resampleLinear(_sine(24000, 440, 24000), 24000, 16000);
      final expected = _sine(16000, 440, 16000);
      var worst = 0.0;
      for (var i = 0; i < out.length; i++) {
        worst = math.max(worst, (out[i] - expected[i]).abs());
      }
      // Linear interpolation of a 440 Hz tone sampled at 24 kHz is close.
      expect(worst, lessThan(0.01));
    });

    test('rejects a rate of zero', () {
      expect(
        () => resampleLinear(Float32List(4), 0, 16000),
        throwsArgumentError,
      );
    });
  });

  test('PCM16 becomes samples in [-1, 1]; an odd byte is ignored', () {
    final samples = pcm16ToFloat([0x00, 0x80, 0xff, 0x7f, 0x00, 0x00, 0x01]);
    expect(samples, hasLength(3));
    expect(samples[0], -1);
    expect(samples[1], closeTo(1, 0.0001));
    expect(samples[2], 0);
    // 24 kHz PCM16 to 16 kHz samples.
    expect(speakerSamples(tone(1500, 0.5), fromRate: 24000), hasLength(24000));
  });

  group('embeddings', () {
    test('cosine similarity', () {
      expect(cosineSimilarity([1, 0], [1, 0]), 1);
      expect(cosineSimilarity([1, 0], [0, 1]), 0);
      expect(cosineSimilarity([1, 0], [-2, 0]), -1);
      expect(cosineSimilarity([3, 4], [6, 8]), closeTo(1, 1e-9));
      expect(cosineSimilarity([1, 1], [1, 0]), closeTo(math.sqrt1_2, 1e-9));
      expect(cosineSimilarity([0, 0], [1, 0]), 0);
      expect(cosineSimilarity([1, 0], [1, 0, 0]), 0);
    });

    test('l2Normalize scales to length 1', () {
      expect(l2Normalize([3, 4]), [closeTo(0.6, 1e-6), closeTo(0.8, 1e-6)]);
      expect(l2Normalize([0, 0]), [0, 0]);
    });

    test(
      'a voiceprint normalises each embedding, averages, and normalises',
      () {
        // Without normalising first the long [0, 10] would dominate.
        final print = averageVoiceprint([
          [3, 4, 0],
          [0, 10, 0],
          [0, 0, 2],
        ]);
        final sum = [0.6, 1.8, 1.0];
        final norm = math.sqrt(sum.fold<double>(0, (a, v) => a + v * v));
        for (var i = 0; i < 3; i++) {
          expect(print[i], closeTo(sum[i] / norm, 1e-6));
        }
        expect(cosineSimilarity(print, print), closeTo(1, 1e-6));
        expect(() => averageVoiceprint([]), throwsArgumentError);
        expect(
          () => averageVoiceprint([
            [1, 0],
            [1, 0, 0],
          ]),
          throwsArgumentError,
        );
      },
    );
  });

  group('takes', () {
    test('silence either side is trimmed, keeping 100 ms around the sound', () {
      final samples = Float32List(16000 * 3)
        ..setAll(16000, _sine(16000, 220, 16000));
      final trimmed = trimSilence(samples);
      // One second of sound plus up to 100 ms either side.
      expect(trimmed.length, inInclusiveRange(16000, 16000 + 3200 + 640));
      expect(trimSilence(Float32List(16000)), isEmpty);
    });

    test('too quiet or too short is refused', () {
      final loud = _sine(16000 * 3, 220, 16000);
      expect(checkTake(loud), isNull);
      expect(checkTake(_sine(16000, 220, 16000)), TakeProblem.tooShort);
      expect(checkTake(_sine(16000, 220, 16000), minSeconds: 1), isNull);
      expect(
        checkTake(_sine(16000 * 3, 220, 16000, amplitude: 0.005)),
        TakeProblem.tooQuiet,
      );
      expect(checkTake(Float32List(0)), TakeProblem.tooQuiet);
    });
  });

  group('turns in windows', () {
    test('1.5 s windows every 0.75 s, plus one ending at the end', () {
      final windows = speechWindows(_sine(16000 * 26 ~/ 10, 220, 16000));
      expect(windows, hasLength(3));
      expect(windows.every((w) => w.length == 24000), isTrue);
    });

    test('a short turn is one window; silence is none', () {
      expect(speechWindows(_sine(16000, 220, 16000)), hasLength(1));
      expect(speechWindows(Float32List(16000)), isEmpty);
      expect(speechWindows(Float32List(16000 * 3)), isEmpty);
    });

    test('pauses are skipped, but a quieter voice is kept', () {
      final samples = Float32List(16000 * 6)
        // A loud voice, a pause, then a voice a third as loud.
        ..setAll(0, _sine(24000, 220, 16000))
        ..setAll(16000 * 4, _sine(32000, 220, 16000, amplitude: 0.15));
      final windows = speechWindows(samples);
      final quiet = windows.where((w) => rms(w) < 0.15).length;
      expect(quiet, greaterThan(0));
      // The 2.5 s gap's middle windows (1.5–3 s, 2.25–3.75 s) are skipped.
      expect(windows.any((w) => rms(w) == 0), isFalse);
    });

    test('a long turn is checked in at most 16 windows, first and last included', () {
      final samples = _sine(16000 * 60, 220, 16000);
      final windows = speechWindows(samples);
      expect(windows, hasLength(16));
      expect(windows.first.offsetInBytes, 0);
      expect(
        windows.last.offsetInBytes ~/ 4 + windows.last.length,
        samples.length,
      );
    });

    test("a turn is the user's only when every window sounds like them", () {
      expect(isUsersTurn([0.8, 0.75, 0.7], 0.64), isTrue);
      // One clearly different stretch: the partner spoke.
      expect(isUsersTurn([0.8, 0.8, 0.1], 0.64), isFalse);
      // A little under the threshold is still them, when the rest is.
      expect(isUsersTurn([0.8, 0.55, 0.75], 0.64), isTrue);
      expect(isUsersTurn([0.6, 0.6], 0.64), isFalse);
      expect(isUsersTurn([], 0.64), isFalse);
    });
  });

  group('both voices', () {
    test('the best of several examples', () {
      expect(bestSimilarity([1, 0], const []), -1);
      expect(
        bestSimilarity(
          [1, 0],
          const [
            [0, 1],
            [1, 1],
          ],
        ),
        closeTo(0.7071, 1e-4),
      );
    });

    test('without the partner\'s voice, the fixed rule; clear turns are confident', () {
      final mine = judgeTurn([
        (user: 0.8, partner: null),
        (user: 0.7, partner: null),
      ], 0.5);
      expect(mine.interviewee, isTrue);
      expect(mine.score, closeTo(0.75, 1e-9));
      expect(mine.partnerScore, isNull);
      final theirs = judgeTurn([
        (user: 0.1, partner: null),
        (user: 0.2, partner: null),
      ], 0.5);
      expect(theirs.interviewee, isFalse);
      expect(theirs.confident, isTrue);
      // Below the threshold but not clearly someone else's.
      expect(judgeTurn([(user: 0.45, partner: null)], 0.5).confident, isFalse);
      expect(judgeTurn(const [], 0.5).score, isNull);
    });

    test('with it, by which voice each window is closer to', () {
      // Under the fixed threshold, yet clearly closer to the user's voice.
      final mine = judgeTurn([
        (user: 0.45, partner: 0.2),
        (user: 0.48, partner: 0.25),
      ], 0.5);
      expect(mine.interviewee, isTrue);
      expect(mine.partnerScore, closeTo(0.225, 1e-9));
      // Above the threshold, yet closer to the partner's.
      final theirs = judgeTurn([
        (user: 0.6, partner: 0.8),
        (user: 0.55, partner: 0.75),
      ], 0.5);
      expect(theirs.interviewee, isFalse);
      expect(theirs.confident, isTrue);
      // One window clearly the partner's: a mixed turn is the interviewer's.
      expect(
        judgeTurn([
          (user: 0.8, partner: 0.2),
          (user: 0.3, partner: 0.7),
        ], 0.5).interviewee,
        isFalse,
      );
      // Far from the user's voice altogether: not theirs.
      expect(judgeTurn([(user: 0.2, partner: 0.0)], 0.5).interviewee, isFalse);
    });

    test('calibration suggests a threshold between the two voices', () {
      expect(quantile(const [], 0.5).isNaN, isTrue);
      expect(quantile(const [1, 2, 3, 4, 5], 0.5), 3);
      expect(quantile(const [0, 10], 0.2), closeTo(2, 1e-9));
      final c = calibrate(
        const [0.7, 0.75, 0.8, 0.72],
        const [0.2, 0.3, 0.25, 0.1],
      )!;
      expect(c.user, (0.7, 0.8));
      expect(c.partner, (0.1, 0.3));
      expect(c.suggested, greaterThan(0.3));
      expect(c.suggested, lessThan(0.7));
      expect(c.overlap, isFalse);
      final close = calibrate(const [0.5, 0.55], const [0.5, 0.52])!;
      expect(close.overlap, isTrue);
      // Kept within the slider's range.
      expect(calibrate(const [0.95], const [0.9])!.suggested, 0.8);
      expect(calibrate(const [], const [0.1]), isNull);
    });

    test('filler: acknowledgements, not questions', () {
      for (final t in [
        'Yes.',
        'Okay, continue.',
        'Hmm',
        'Mm-hmm.',
        'Haan ji',
        'Accha, theek hai.',
        'हाँ',
        'Right, go on.',
        '',
      ]) {
        expect(isFillerTranscript(t), isTrue, reason: t);
      }
      for (final t in [
        'Why?',
        'Okay, solve that GeeksforGeeks problem now.',
        'Continue with the system design.',
        'What is a closure?',
        'Yes yes yes yes yes',
      ]) {
        expect(isFillerTranscript(t), isFalse, reason: t);
      }
    });
  });

  group('LiveVoice', () {
    test('with the partner\'s reading, a turn goes to the closer voice', () async {
      // One window of 1.5 s; the embedder hands out set embeddings.
      final samples = Float32List.fromList(List.filled(24000, 0.3));
      final embedder = FakeEmbedder(
        queue: [
          [0.8, 0.6], // before the reading: below 0.9, the interviewer's
          [0, 1], // the partner's reading: a window...
          [0, 1], // ... and the whole
          [0.8, 0.6], // after it: closer to the user's voice than theirs
        ],
      );
      final voice = LiveVoice(
        embedder: embedder,
        voiceprint: const [1, 0],
        threshold: 0.9,
      );
      final before = await voice.judge(samples);
      expect(before.verdict.interviewee, isFalse);
      expect(before.verdict.partnerScore, isNull);

      voice.setPartner(await voice.examplesOf(samples));
      expect(voice.partnerRecorded, isTrue);
      expect(voice.partnerExamples, hasLength(2));
      final after = await voice.judge(samples);
      expect(after.verdict.interviewee, isTrue);
      expect(after.verdict.score, closeTo(0.8, 1e-6));
      expect(after.verdict.partnerScore, closeTo(0.6, 1e-6));
      expect(after.embedding, isNotNull);
    });

    test('a voiceprint\'s takes count, and corrections add examples', () async {
      final embedder = FakeEmbedder(
        queue: [
          [0, 1],
        ],
      );
      final voice = LiveVoice(
        embedder: embedder,
        voiceprint: const [1, 0],
        threshold: 0.5,
        examples: const [
          [0, 1],
          [1, 2, 3],
        ],
      );
      expect(voice.userExamples, hasLength(2));
      expect(
        await voice.windowSimilarities(Float32List.fromList(List.filled(8000, 0.3))),
        [closeTo(1, 1e-6)],
      );
      // Learned turns: needed twice before they count.
      voice.learnPartner(const [1, 1]);
      expect(voice.knowsPartner, isFalse);
      voice.learnPartner(const [1, 1]);
      expect(voice.knowsPartner, isTrue);
      voice.addUserExample(const [1, 1]);
      expect(voice.userExamples, hasLength(3));
      for (var i = 0; i < 40; i++) {
        voice.addPartnerExample(const [0, 1]);
        voice.addUserExample(const [0, 1]);
      }
      expect(voice.partnerExamples, hasLength(liveMaxExamples));
      expect(voice.userExamples, hasLength(liveMaxExamples + 1));
      expect(voice.userExamples.first, voice.voiceprint);
    });
  });
}
